import { z } from 'zod';

const id = z.string().min(1).max(128);
const fact = z.strictObject({ id, text: z.string(), evidenceId: id });
const evidence = z.strictObject({
  id,
  source: z.string(),
  href: z
    .string()
    .regex(/^\/(?:analytics|devices(?:\/(?:[a-zA-Z0-9_-]{1,100}|deleted\/detail))?)$/),
  scope: z.string(),
  computedAt: z.iso.datetime().nullable(),
  retrievedAt: z.iso.datetime(),
  filters: z.record(z.string(), z.unknown()),
  details: z.array(z.string()),
});

export const answerSchema = z
  .strictObject({
    mode: z.enum(['answered', 'fallback', 'refused']),
    observations: z.array(fact).max(20),
    evidence: z.array(evidence).max(6),
    interpretations: z
      .array(z.strictObject({ text: z.string(), evidenceIds: z.array(id).min(1) }))
      .max(8),
    limitations: z.array(z.string()),
  })
  .refine(answer => {
    const ids = new Set(answer.evidence.map(item => item.id));
    return (
      ids.size === answer.evidence.length &&
      answer.observations.every(item => ids.has(item.evidenceId)) &&
      answer.interpretations.every(item => item.evidenceIds.every(key => ids.has(key)))
    );
  });

export type Fact = z.infer<typeof fact>;
export type Evidence = z.infer<typeof evidence>;
export type AssistantAnswer = z.infer<typeof answerSchema>;
