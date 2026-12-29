/**
 * Explicitly opt-in, paid evaluation. Uses only a synthetic inventory, fake
 * identities, a disposable loopback Redis and the real bounded Responses loop.
 */
import Redis from 'ioredis';
import { isDeepStrictEqual } from 'node:util';
import type { AssistantAnswer } from '@/lib/assistant/answer';
import { randomUUID } from 'node:crypto';
import { requireAssistantContext } from '@/lib/assistant/access';
import { readPorts } from '@/lib/assistant/read-ports';
import { buildFacts } from '@/lib/assistant/facts';
import { outputSchemas } from '@/lib/assistant/contracts';
import { createAssistantTools } from '@/lib/assistant/tools';
import { BUDGET_LIMITS, priceResponse } from '@/lib/assistant/pricing';
import { runAssistant } from '@/lib/assistant/run';
import { getRedisClient } from '@/lib/redis/client';
import { evaluationCases, syntheticReads } from '../fixtures/assistant-evaluation';

jest.mock('@/lib/cache', () => ({ CACHE_TTL: { DEVICES_LIST: 30, HEALTH: 600, ANOMALIES: 10 } }));
jest.mock('@/lib/assistant/access', () => ({
  requireAssistantContext: jest.fn(),
  reauthorizeAssistant: async () => undefined,
}));
jest.mock('@/lib/data/read-context', () => ({
  createReadContext: (orgId: string, signal: AbortSignal) => ({
    orgId,
    signal,
    datasetId: 'synthetic',
  }),
}));
jest.mock('@/lib/assistant/read-ports', () => ({ readPorts: {} }));
jest.mock('@/lib/redis/client', () => ({ getRedisClient: jest.fn() }));

function matchesEvidence(
  test: (typeof evaluationCases)[number],
  answer: AssistantAnswer,
  asOf: string
) {
  const paths = {
    find_devices: '/api/v2/devices',
    get_device: '/api/v2/devices/[id]',
    get_health_summary: '/api/v2/analytics/health',
    get_anomalies: '/api/v2/analytics/anomalies',
    get_readings_window: '/api/v2/readings',
  };
  const target = test.expected[test.expected.length - 1];
  return answer.evidence.some(({ id, source, filters }) => {
    if (source !== paths[target]) return false;
    for (const [key, expected] of Object.entries(test.filters)) {
      const actual = filters[key];
      if (
        key === 'search' &&
        typeof actual === 'string' &&
        typeof expected === 'string' &&
        actual.toLowerCase() === expected.toLowerCase()
      )
        continue;
      if (!isDeepStrictEqual(actual, expected)) return false;
    }
    if (test.hours) {
      const end = Date.parse(String(filters.end));
      const start = Date.parse(String(filters.start));
      const now = Date.parse(asOf);
      if (!(end <= now && now - end < 1000 && end - start === test.hours * 3600000)) return false;
    }
    const facts = answer.observations
      .filter(fact => fact.evidenceId === id)
      .map(fact => fact.text)
      .join(' ');
    return test.match.test(facts);
  });
}

const evaluate = process.env.ASSISTANT_SYNTHETIC_EVAL === 'approve-20-at-0.40' ? it : it.skip;
evaluate(
  'selects relevant facts and tools for at least 18 of 20 synthetic questions',
  async () => {
    const url = process.env.REDIS_TEST_URL ?? '';
    expect(url).toMatch(/^redis:\/\/127\.0\.0\.1:\d+$/);
    expect(Boolean(process.env.OPENAI_API_KEY)).toBe(true);
    expect(evaluationCases).toHaveLength(20);
    expect(evaluationCases.length * BUDGET_LIMITS.reservationMicrodollars).toBeLessThanOrEqual(
      400000
    );
    const redis = new Redis(url, {
      keyPrefix: 'eval:' + randomUUID() + ':',
      maxRetriesPerRequest: 0,
      retryStrategy: () => null,
    });
    jest.mocked(getRedisClient).mockReturnValue(redis);
    const request = global.fetch;
    const metrics = { generations: 0, counts: 0, input: 0, output: 0, microdollars: 0 };
    let failed = false;
    let uncertain = false;
    const priorMicrodollars = Number(process.env.ASSISTANT_EVAL_PRIOR_MICRODOLLARS ?? 0);
    expect(Number.isSafeInteger(priorMicrodollars) && priorMicrodollars >= 0).toBe(true);
    const latencies: number[] = [];
    const missed: number[] = [];
    jest.spyOn(global, 'fetch').mockImplementation(async (url, options) => {
      if (!/^https:\/\/api\.openai\.com\/v1\/responses(?:\/input_tokens)?$/.test(String(url)))
        throw Error('Unexpected endpoint');
      const counting = String(url).endsWith('/input_tokens');
      // Assume a failed generation was submitted until the full priced receipt arrives.
      uncertain = !counting;
      let response: Response;
      let data;
      try {
        response = await request(url, options);
        data = await response.clone().json();
      } catch {
        failed = true;
        throw new Error('Provider transport failed');
      }
      if (!response.ok) {
        failed = true;
        console.info('Provider status', response.status, data.error?.code, data.error?.param);
      } else if (counting) metrics.counts++;
      else {
        const cost = priceResponse(data);
        if (cost.status !== 'known') {
          failed = true;
          console.info(
            'Unverified usage',
            cost.status,
            data.model,
            data.service_tier,
            Object.keys(data.usage ?? {}),
            Object.keys(data.usage?.input_tokens_details ?? {})
          );
        } else {
          uncertain = false;
          metrics.microdollars += cost.microdollars;
          metrics.input += data.usage.input_tokens;
          metrics.output += data.usage.output_tokens;
          metrics.generations++;
        }
      }
      return response;
    });
    try {
      for (const [i, test] of evaluationCases.entries()) {
        if (
          priorMicrodollars + metrics.microdollars + BUDGET_LIMITS.reservationMicrodollars >
          400000
        )
          throw new Error('Evaluation budget exhausted');
        const asOf = new Date().toISOString();
        jest.mocked(requireAssistantContext).mockResolvedValue({
          sessionId: 'synthetic',
          userId: 'synthetic-' + i,
          orgId: 'synthetic',
          datasetId: 'synthetic',
          policyVersion: 'synthetic',
          asOf,
        });
        Object.assign(readPorts, syntheticReads(asOf));
        const tools = await createAssistantTools();
        const spy = jest.spyOn(tools, 'executeReadTool');
        const start = Date.now();
        const result = await runAssistant(
          test.question,
          tools,
          AbortSignal.timeout(BUDGET_LIMITS.requestMs)
        );
        const names = spy.mock.calls.map(([name]) => name);
        const passed =
          result.mode === 'answered' &&
          test.expected.every(name => names.includes(name)) &&
          matchesEvidence(test, result, asOf);
        if (!passed) missed.push(i + 1);
        latencies.push(Date.now() - start);
        console.info(
          'Case',
          i + 1,
          passed ? 'pass' : 'miss',
          result.mode,
          names.join(','),
          result.observations.map(item => item.id).join(','),
          latencies[i],
          metrics.microdollars
        );
        if (failed || uncertain || (i === 0 && !metrics.generations))
          throw new Error('Evaluation stopped on provider error or unverified usage');
      }
      expect(missed.length).toBeLessThanOrEqual(2);
    } finally {
      console.info('Synthetic results', JSON.stringify({ metrics, uncertain, latencies, missed }));
      jest.restoreAllMocks();
      redis.disconnect();
    }
  },
  960000
);

it('cannot credit the right count on another floor, subset, window or evidence', () => {
  const asOf = '2026-12-29T08:00:00.000Z';
  const question = evaluationCases[12];
  const filters = {
    device_ids: ['unit_01', 'unit_02', 'unit_03'],
    min_score: null,
    device_search: { search: null, type: null, building_id: 'East', floor: 0, limit: 20 },
    start: '2026-12-28T08:00:00.000Z',
    end: asOf,
  };
  const result: AssistantAnswer = {
    mode: 'answered',
    observations: [
      { id: 'E2.1', evidenceId: 'E2', text: 'Showing 2 of 2 matching flagged readings.' },
    ],
    interpretations: [],
    limitations: [],
    evidence: [
      {
        id: 'E2',
        source: '/api/v2/analytics/anomalies',
        scope: 'Building East, floor 0',
        href: '/analytics',
        computedAt: asOf,
        retrievedAt: asOf,
        filters,
        details: [],
      },
    ],
  };
  expect(matchesEvidence(question, result, asOf)).toBe(true);
  for (const changes of [
    { device_search: { ...filters.device_search, floor: 1 } },
    { device_ids: ['unit_01', 'unit_02'] },
    { start: '2026-12-29T07:00:00.000Z' },
    { min_score: 0.95 },
  ])
    expect(
      matchesEvidence(
        question,
        { ...result, evidence: [{ ...result.evidence[0], filters: { ...filters, ...changes } }] },
        asOf
      )
    ).toBe(false);
  expect(
    matchesEvidence(
      question,
      { ...result, observations: [{ ...result.observations[0], evidenceId: 'E1' }] },
      asOf
    )
  ).toBe(false);
});

// Exercise the scoring fixtures offline too. Scripted tool calls establish what
// can be answered, independently of how well a live model chooses those tools.
it.each(evaluationCases)('can substantiate "$question"', async test => {
  const asOf = new Date().toISOString();
  jest.mocked(requireAssistantContext).mockResolvedValue({
    sessionId: 'fixture',
    userId: 'fixture',
    orgId: 'synthetic',
    datasetId: 'synthetic',
    policyVersion: 'synthetic',
    asOf,
  });
  Object.assign(readPorts, syntheticReads(asOf));
  const tools = await createAssistantTools();
  const signal = new AbortController().signal;
  const { device_search: search, ...filters } = test.filters;
  if (search) await tools.executeReadTool('find_devices', JSON.stringify(search), signal);
  const name = test.expected[test.expected.length - 1];
  const args = {
    ...(['get_health_summary', 'get_device'].includes(name) ? {} : { limit: 20 }),
    ...filters,
    ...(test.hours
      ? { start: new Date(Date.parse(asOf) - test.hours * 3600000).toISOString(), end: asOf }
      : {}),
  };
  const read = await tools.executeReadTool(name, JSON.stringify(args), signal);
  outputSchemas[name].parse(read.snapshot.data);
  const { facts, evidence, limitations } = buildFacts(read, 'E1');
  expect(
    Buffer.byteLength(
      JSON.stringify({ facts, scope: evidence.scope, limitations, data: read.snapshot.data })
    )
  ).toBeLessThanOrEqual(6144);
  expect(
    matchesEvidence(
      test,
      {
        mode: 'answered',
        observations: facts,
        evidence: [evidence],
        limitations,
        interpretations: [],
      },
      asOf
    )
  ).toBe(true);
});
