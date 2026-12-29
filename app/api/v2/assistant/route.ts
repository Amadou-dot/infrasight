import { z } from 'zod';
import { ApiError } from '@/lib/errors';
import { untilAborted } from '@/lib/assistant/abort';
import { BUDGET_LIMITS } from '@/lib/assistant/pricing';
import { runAssistant } from '@/lib/assistant/run';
import { createAssistantTools } from '@/lib/assistant/tools';

export const maxDuration = 60;

const MAX_BODY = 8192;
const schema = z.strictObject({ question: z.string().max(2000).trim().min(1) });
const headers = { 'Cache-Control': 'private, no-store' };
const failures: Record<number, [string, string]> = {
  400: ['BAD_REQUEST', 'Send one question of up to 2,000 characters.'],
  401: ['UNAUTHORIZED', 'Sign in to use the assistant.'],
  403: ['FORBIDDEN', 'Assistant access denied.'],
  408: ['REQUEST_TIMEOUT', 'The request was cancelled or timed out.'],
  413: ['PAYLOAD_TOO_LARGE', 'The request exceeds 8 KiB.'],
  415: ['UNSUPPORTED_MEDIA_TYPE', 'Send the question as JSON.'],
  429: ['RATE_LIMIT_EXCEEDED', 'The assistant has reached its request limit.'],
  503: ['SERVICE_UNAVAILABLE', 'The assistant is unavailable.'],
};

function validateHeaders(request: Request) {
  const origin = process.env.ASSISTANT_ORIGIN;
  if (!origin || !/^https?:\/\//.test(origin) || new URL(origin).origin !== origin)
    throw ApiError.serviceUnavailable('Missing assistant origin');
  const site = request.headers.get('sec-fetch-site');
  if (request.headers.get('origin') !== origin || (site !== null && site !== 'same-origin'))
    throw ApiError.forbidden();
  if (
    !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get('content-type') ?? '')
  )
    throw new ApiError('UNSUPPORTED_MEDIA_TYPE', 415, 'Expected JSON');
}

async function readQuestion(request: Request, signal: AbortSignal) {
  const large = new ApiError('PAYLOAD_TOO_LARGE', 413, 'Body limit exceeded');
  if (Number(request.headers.get('content-length')) > MAX_BODY) throw large;
  const reader = request.body?.getReader();
  const invalid = ApiError.badRequest('Invalid question');
  if (!reader) throw invalid;
  const buffer = new Uint8Array(MAX_BODY);
  let offset = 0;
  try {
    for (;;) {
      const { done, value } = await untilAborted(signal, () => reader.read());
      if (done) break;
      if (value.byteLength > MAX_BODY - offset) throw large;
      buffer.set(value, offset);
      offset += value.byteLength;
    }
    const text = new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, offset));
    return schema.parse(JSON.parse(text)).question;
  } catch (error) {
    void reader.cancel().catch(() => undefined);
    throw error === large ? large : invalid;
  } finally {
    reader.releaseLock();
  }
}

export async function POST(request: Request) {
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(BUDGET_LIMITS.requestMs)]);
  try {
    validateHeaders(request);
    const question = await readQuestion(request, signal);
    const tools = await untilAborted(signal, createAssistantTools);
    const answer = await runAssistant(question, tools, signal);
    return Response.json(answer, { headers });
  } catch (error) {
    // Do not pass request bodies, upstream errors or arbitrary metadata to telemetry or the browser.
    const api = error instanceof ApiError ? error : null;
    const status = signal.aborted ? 408 : api && failures[api.statusCode] ? api.statusCode : 503;
    const [code, message] = failures[status];
    const retry = api?.metadata?.retryAfter;
    const response = Response.json({ error: { code, message } }, { status, headers });
    if (status === 429 && typeof retry === 'number' && Number.isSafeInteger(retry) && retry > 0)
      response.headers.set('Retry-After', String(retry));
    return response;
  }
}
