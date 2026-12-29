import type { AssistantAnswer } from '@/lib/assistant/answer';

// Fixed, synthetic snapshots. Neither example reads the current fleet.
const snapshot = {
  id: 'E1',
  scope: 'All buildings',
  href: '/analytics',
  retrievedAt: '2026-11-25T15:20:00.000Z',
};

export const examples: { question: string; answer: AssistantAnswer }[] = [
  {
    question: 'Which devices need attention?',
    answer: {
      mode: 'answered',
      observations: [
        { id: 'F1', evidenceId: 'E1', text: '4 distinct devices need attention out of 20.' },
        {
          id: 'F2',
          evidenceId: 'E1',
          text: '3 missed a check-in, 2 have low batteries and 1 reported an error.',
        },
      ],
      interpretations: [
        {
          text: 'Start with device_016. It missed a check-in and has just 12% battery left.',
          evidenceIds: ['E1'],
        },
      ],
      limitations: ['[E1] One device can have multiple issues.'],
      evidence: [
        {
          ...snapshot,
          source: '/api/v2/analytics/health',
          computedAt: '2026-11-25T15:19:30.000Z',
          filters: { offline_threshold_minutes: 5, battery_warning_threshold: 20 },
          details: [
            'Last seen over 5 minutes ago · device_015, device_016, device_017',
            'Below 20% battery · device_016 (12%), device_018 (18%)',
            'Error status · device_015',
          ],
        },
      ],
    },
  },
  {
    question: 'What was flagged in the last 24 hours?',
    answer: {
      mode: 'answered',
      observations: [
        { id: 'F1', evidenceId: 'E1', text: '25 flagged readings came from 2 devices.' },
        {
          id: 'F2',
          evidenceId: 'E1',
          text: 'The latest flagged temperature was 45.2°C on device_015 at 15:05 UTC.',
        },
      ],
      interpretations: [
        {
          text: 'Check the humidity sensor before relying on its readings. The sample below failed validation.',
          evidenceIds: ['E1'],
        },
      ],
      limitations: [
        '[E1] Only 2 of 25 readings are shown. A simulated flag cannot establish a real fault.',
      ],
      evidence: [
        {
          ...snapshot,
          source: '/api/v2/analytics/anomalies',
          computedAt: snapshot.retrievedAt,
          filters: { start: '2026-11-24T15:20:00.000Z', end: snapshot.retrievedAt, limit: 2 },
          details: [
            'device_015 · 8 flags · 45.2°C at 15:05 UTC · simulated, valid',
            'device_020 · 17 flags · 71% humidity at 15:04 UTC · simulated, invalid',
          ],
        },
      ],
    },
  },
];
