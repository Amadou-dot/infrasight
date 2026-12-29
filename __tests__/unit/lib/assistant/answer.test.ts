import { answerSchema } from '@/lib/assistant/answer';

const source = {
  id: 'E1',
  source: '/api/v2/devices/[id]',
  href: '/devices/deleted/detail',
  scope: 'device',
  computedAt: null,
  retrievedAt: '2026-12-29T12:00:00Z',
  filters: {},
  details: [],
};
const answer = {
  mode: 'answered',
  observations: [{ id: 'F1', text: 'Active', evidenceId: 'E1' }],
  interpretations: [],
  limitations: [],
  evidence: [source],
};
it('accepts server device links and rejects non-device, encoded and external destinations', () => {
  expect(answerSchema.parse(answer)).toEqual(answer);
  for (const href of [
    '//example.org',
    '/devices/../admin',
    '/devices/%2e%2e',
    '/api/v2/cron/simulate',
    'javascript:alert(1)',
  ])
    expect(answerSchema.safeParse({ ...answer, evidence: [{ ...source, href }] }).success).toBe(
      false
    );
});
it('rejects missing references and extra payload fields', () => {
  expect(answerSchema.safeParse({ ...answer, evidence: [] }).success).toBe(false);
  expect(answerSchema.safeParse({ ...answer, rawPrompt: 'secret' }).success).toBe(false);
});
