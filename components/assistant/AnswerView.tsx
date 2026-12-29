import Link from 'next/link';
import { ArrowUpRight, ChevronDown } from 'lucide-react';
import type { AssistantAnswer, Evidence } from '@/lib/assistant/answer';

function formatUTC(iso: string) {
  return iso.replace('T', ' ').replace(/(\.000)?Z$/, ' UTC');
}

function formatFilter(key: string, value: unknown) {
  if (typeof value === 'string') return key === 'start' || key === 'end' ? formatUTC(value) : value;
  if (Array.isArray(value) && value.every(entry => typeof entry === 'string'))
    return value.length ? value.join(', ') : 'None';
  if (key === 'battery_warning_threshold' && typeof value === 'number') return value + '%';
  return JSON.stringify(value);
}

function EvidenceDetails({ item, recorded }: { item: Evidence; recorded: boolean }) {
  const { source, filters, href } = item;
  const filterEntries = Object.entries(filters).filter(([, value]) => value !== null);

  return (
    <details className="group border-t pt-2 text-sm">
      <summary
        className="flex w-fit cursor-pointer items-center gap-1 font-medium hover:underline"
        aria-label={'View evidence for ' + item.id}
      >
        <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden />
        View evidence
      </summary>
      <div className="mt-3 space-y-3">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs [&_dt]:text-muted-foreground">
          <dt>Source</dt>
          <dd className="font-mono">{source}</dd>
          <dt>Computed</dt>
          <dd>{item.computedAt ? formatUTC(item.computedAt) : 'Unknown'}</dd>
          <dt>Retrieved</dt>
          <dd>{formatUTC(item.retrievedAt)}</dd>
        </dl>
        {filterEntries.length > 0 && (
          <ul className="space-y-1 text-xs">
            {filterEntries.map(([key, value]) => (
              <li key={key}>
                <span className="capitalize text-muted-foreground">
                  {key.replaceAll('_', ' ')}{' '}
                </span>
                {formatFilter(key, value)}
              </li>
            ))}
          </ul>
        )}
        <ul className="max-h-60 space-y-1 overflow-auto text-xs">
          {item.details.map((detail, index) => (
            <li key={index}>{detail}</li>
          ))}
        </ul>
        {!recorded && (
          <Link
            href={href === '/analytics' ? '/analytics#analytics-grid' : href}
            prefetch={false}
            className="inline-flex items-center gap-1 text-sm font-medium hover:underline"
          >
            {href === '/analytics'
              ? 'View analytics charts'
              : href === '/devices'
                ? 'Open devices'
                : 'Open device'}
            <ArrowUpRight aria-hidden className="size-4" />
          </Link>
        )}
      </div>
    </details>
  );
}

export default function AnswerView({
  answer,
  recorded = false,
}: {
  answer: AssistantAnswer;
  recorded?: boolean;
}) {
  return (
    <div className="space-y-4 text-sm [overflow-wrap:anywhere]">
      {answer.mode !== 'answered' && (
        <p className="font-medium">
          {answer.mode === 'refused'
            ? 'The assistant declined to answer.'
            : answer.observations.length
              ? 'Partial answer'
              : 'No verified answer available.'}
        </p>
      )}
      {answer.evidence.length > 0 && (
        <div className="grid items-start gap-3 lg:grid-cols-[repeat(auto-fit,minmax(22rem,1fr))]">
          {answer.evidence.map(item => (
            <section key={item.id} className="min-w-0 space-y-2 rounded-lg border bg-muted/30 p-4">
              <h3 className="flex items-start gap-2 font-semibold">
                <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">{item.id}</span>
                <span>{item.scope}</span>
              </h3>
              {answer.observations
                .filter(fact => fact.evidenceId === item.id)
                .map(fact => (
                  <p key={fact.id}>{fact.text}</p>
                ))}
              <EvidenceDetails item={item} recorded={recorded} />
            </section>
          ))}
        </div>
      )}
      {answer.interpretations.length > 0 && (
        <div className="space-y-1 border-l-2 border-purple-400 pl-3">
          <h3 className="font-semibold">Provisional interpretation</h3>
          {answer.interpretations.map(({ text, evidenceIds }, index) => (
            <p key={index}>
              {text}{' '}
              <span className="text-xs text-muted-foreground">[{evidenceIds.join(', ')}]</span>
            </p>
          ))}
        </div>
      )}
      {answer.limitations.length > 0 && (
        <div className="space-y-1">
          <h3 className="font-medium">Limitations</h3>
          <ul className="space-y-1 text-muted-foreground">
            {answer.limitations.map((message, index) => (
              <li key={index}>{message}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
