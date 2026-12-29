'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useAuth } from '@clerk/nextjs';
import { ArrowRight, LoaderCircle, Sparkles, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { answerSchema, type AssistantAnswer } from '@/lib/assistant/answer';
import AnswerView from './AnswerView';
import { examples } from './examples';

function RecordedExamples() {
  const [selected, setSelected] = useState<number | null>(null);
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {examples.map(({ question }, index) => (
          <Button
            key={question}
            type="button"
            variant={selected === index ? 'default' : 'outline'}
            className="h-auto whitespace-normal py-2 text-left"
            aria-pressed={selected === index}
            onClick={() => setSelected(selected === index ? null : index)}
          >
            {question}
            {selected === index ? <X aria-hidden /> : <ArrowRight aria-hidden />}
          </Button>
        ))}
      </div>
      <div aria-live="polite" className="empty:hidden">
        {selected !== null && (
          <>
            <p className="mb-2 text-xs text-muted-foreground">Recorded on November 25, 2026</p>
            <AnswerView key={selected} answer={examples[selected].answer} recorded />
          </>
        )}
      </div>
    </>
  );
}

function errorMessage(status?: number) {
  switch (status) {
    case 400:
    case 413:
      return 'Try a shorter question about your devices.';
    case 401:
      return 'Sign in again to ask a question.';
    case 403:
      return 'Only approved pilot members can ask live questions.';
    case 429:
      return 'Request limit reached. Please try again later.';
    default:
      return 'The assistant is unavailable. Please try again later.';
  }
}

function QuestionForm() {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<AssistantAnswer | null>(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const active = useRef<AbortController | null>(null);

  function cancel() {
    active.current?.abort();
    active.current = null;
    setPending(false);
  }

  // A cached route can hide and resume with its form state intact.
  useEffect(() => cancel, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (active.current || !question.trim()) return;
    const controller = new AbortController();
    active.current = controller;
    setPending(true);
    setError('');
    setAnswer(null);
    try {
      const response = await fetch('/api/v2/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: question.trim() }),
        cache: 'no-store',
        mode: 'same-origin',
        redirect: 'error',
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if (!response.ok) {
        setError(errorMessage(response.status));
        return;
      }
      const parsed = answerSchema.safeParse(await response.json());
      if (controller.signal.aborted) return;
      if (parsed.success) setAnswer(parsed.data);
      else setError(errorMessage());
    } catch {
      if (!controller.signal.aborted) setError(errorMessage());
    } finally {
      if (!controller.signal.aborted) {
        active.current = null;
        setPending(false);
      }
    }
  }

  return (
    <>
      <form onSubmit={submit} className="flex gap-2">
        <input
          className="h-10 min-w-0 flex-1 rounded-md border bg-background px-3 text-sm focus-visible:ring-2 focus-visible:ring-ring"
          aria-label="Question"
          aria-describedby="assistant-help"
          autoComplete="off"
          spellCheck={false}
          maxLength={2000}
          disabled={pending}
          placeholder="Which devices need attention?"
          value={question}
          onChange={event => {
            setQuestion(event.target.value);
            setAnswer(null);
            setError('');
          }}
        />
        {pending ? (
          <Button key="cancel" type="button" size="lg" variant="outline" onClick={cancel}>
            <LoaderCircle className="motion-safe:animate-spin" aria-hidden /> Cancel
          </Button>
        ) : (
          <Button key="ask" type="submit" size="lg" disabled={!question.trim()}>
            Ask <ArrowRight aria-hidden />
          </Button>
        )}
      </form>
      <p id="assistant-help" className="text-xs text-muted-foreground">
        Ask about device health or flagged readings. Include the building or floor in your question
        to narrow the results.
      </p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div aria-live="polite" className="empty:hidden">
        {pending && <span className="sr-only">Checking device data…</span>}
        {answer && <AnswerView answer={answer} />}
      </div>
    </>
  );
}

export default function AssistantPanel() {
  const { isLoaded, isSignedIn, sessionId, userId, orgId } = useAuth();
  if (!isLoaded) return null;
  const live = isSignedIn && userId && sessionId && orgId;
  return (
    <Card className="sentry-block mb-6 gap-3 px-4 py-4 sm:px-6" data-sentry-block>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="flex items-center gap-2 font-semibold">
          <Sparkles className="size-5 text-purple-600 dark:text-purple-400" aria-hidden />
          Analytics assistant
        </h2>
        <span className="text-xs text-muted-foreground">
          {live ? 'Read-only pilot' : 'Recorded example — simulation data'}
        </span>
      </div>
      {/* Remount on every identity change so a previous session can never paint its answer here. */}
      {live ? <QuestionForm key={[sessionId, userId, orgId].join(':')} /> : <RecordedExamples />}
    </Card>
  );
}
