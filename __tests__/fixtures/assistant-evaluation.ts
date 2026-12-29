import { ToolError, type ToolData, type ToolName } from '@/lib/assistant/contracts';
import type { readPorts } from '@/lib/assistant/read-ports';

type Device = ToolData<'find_devices'>['rows'][number];
type Reading = ToolData<'get_readings_window'>['rows'][number];

function page<T>(matches: T[], limit: number) {
  const rows = matches.slice(0, limit);
  return {
    rows,
    total: matches.length,
    returned: rows.length,
    truncated: matches.length > rows.length,
  };
}

// Intentionally no database imports. The evaluation receives only this fictitious building.
export function syntheticReads(asOf: string): typeof readPorts {
  const ago = (minutes: number) => new Date(Date.parse(asOf) - minutes * 60_000).toISOString();
  const snapshot = <T>(data: T) => ({ data, computedAt: asOf, retrievedAt: asOf });
  const devices: Device[] = Array.from({ length: 24 }, (_, index) => {
    const number = String(index + 1).padStart(2, '0');
    return {
      id: `unit_${number}`,
      serial_number: `SN-${number}`,
      type: index === 2 ? 'humidity' : 'temperature',
      building_id: 'East',
      floor: index < 3 ? 0 : 1,
      room_name: index < 2 ? 'Lab' : index === 2 ? 'Lobby' : `Office ${number}`,
      status: index === 1 ? 'error' : 'active',
    };
  });
  function deviceById(id: string) {
    const match = devices.find(device => device.id === id);
    if (!match) throw new ToolError('DEVICE_UNAVAILABLE');
    return match;
  }
  function inLocation(args: { building_id: string | null; floor: number | null }) {
    return devices.filter(
      row =>
        (args.building_id === null || row.building_id === args.building_id) &&
        (args.floor === null || row.floor === args.floor)
    );
  }
  const offline = { id: 'unit_01', last_seen: ago(12) };
  const errors = { id: 'unit_02', error_count: 3 };
  const batteries = [
    { id: 'unit_01', battery_level: 12 },
    { id: 'unit_02', battery_level: 15 },
  ];

  function reading(
    device_id: string,
    minutes: number,
    value: number,
    score?: number,
    valid = true
  ): Reading {
    const { type } = deviceById(device_id);
    return {
      id: `r_${minutes}`,
      device_id,
      timestamp: ago(minutes),
      value,
      type,
      unit: type === 'humidity' ? 'percent' : 'celsius',
      source: score === undefined ? 'sensor' : 'simulation',
      is_valid: valid,
      is_anomaly: score !== undefined,
      anomaly_score: score ?? 0,
      confidence_score: null,
    };
  }
  const readings = [
    reading('unit_04', 45, 42, 0.95),
    reading('unit_01', 20, 21),
    reading('unit_01', 15, 38, 0.85),
    reading('unit_02', 7, 55, 0.75, false),
    reading('unit_03', 1, 48),
  ];
  function inWindow(start: string, end: string) {
    return readings.filter(row => row.timestamp >= start && row.timestamp <= end);
  }
  return {
    async find_devices(_ctx, args) {
      const term = args.search?.toLowerCase();
      const rows = inLocation(args).filter(
        row =>
          (!args.type || row.type === args.type) &&
          (!term ||
            row.room_name.toLowerCase().includes(term) ||
            row.serial_number.toLowerCase().includes(term))
      );
      return snapshot(page(rows, args.limit));
    },
    async get_device(_ctx, { device_id }) {
      const device = deviceById(device_id);
      return snapshot({
        ...device,
        last_seen: device_id === offline.id ? offline.last_seen : ago(1),
        battery_level: batteries.find(row => row.id === device_id)?.battery_level ?? 90,
        uptime_percentage: 99,
        error_count: device_id === errors.id ? errors.error_count : 0,
      });
    },
    async get_health_summary(_ctx, args) {
      const rows = inLocation(args);
      const ids = new Set(rows.map(row => row.id));
      function category<T extends { id: string }>(all: T[]) {
        const sample = all.filter(item => ids.has(item.id));
        return { count: sample.length, sample };
      }
      const active = rows.filter(row => row.status === 'active').length;
      const issues = new Set(category([offline, errors, ...batteries]).sample.map(row => row.id));
      return snapshot({
        total_devices: rows.length,
        active_devices: active,
        health_score: rows.length ? Math.round((active / rows.length) * 100) : 100,
        devices_with_issues: issues.size,
        offline: { ...category([offline]), threshold_minutes: 5 as const },
        low_battery: { ...category(batteries), threshold_percent: 20 as const },
        error: category([errors]),
      });
    },
    async get_anomalies(_ctx, args) {
      args.device_ids?.forEach(deviceById);
      const flags = inWindow(args.start, args.end)
        .filter(
          row =>
            row.is_anomaly &&
            (!args.device_ids || args.device_ids.includes(row.device_id)) &&
            (args.min_score === null ||
              (row.anomaly_score !== null && row.anomaly_score >= args.min_score))
        )
        .reverse();
      // There is exactly one simulated flag per flagged device.
      return snapshot({
        ...page(flags, args.limit),
        by_device: flags.map(row => ({
          device_id: row.device_id,
          count: 1,
          avg_score: row.anomaly_score,
        })),
        breakdown_limit: 10 as const,
        includes_invalid: true as const,
        includes_deleted_or_missing_devices: args.device_ids === null,
      });
    },
    async get_readings_window(_ctx, args) {
      deviceById(args.device_id);
      return snapshot(
        page(
          inWindow(args.start, args.end).filter(row => row.device_id === args.device_id),
          args.limit
        )
      );
    },
  };
}

const fleet = { building_id: null, floor: null };
const flags = { device_ids: null, min_score: null };
const floorZero = { building_id: 'East', floor: 0 };
export const evaluationCases: {
  question: string;
  expected: ToolName[];
  filters: Record<string, unknown>;
  hours?: number;
  match: RegExp;
}[] = [
  {
    question: 'What is the current active status score across all devices?',
    expected: ['get_health_summary'],
    filters: fleet,
    match: /23 of 24.*96%/,
  },
  {
    question: 'What is the current health score on floor 0 of building East?',
    expected: ['get_health_summary'],
    filters: floorZero,
    match: /2 of 3.*67%/,
  },
  {
    question:
      'How many distinct devices on floor 0 have any health issues, without double counting?',
    expected: ['get_health_summary'],
    filters: { ...fleet, floor: 0 },
    match: /2 distinct devices/,
  },
  {
    question: 'Which devices have low batteries on floor 0? Include their battery percentages.',
    expected: ['get_health_summary'],
    filters: { ...fleet, floor: 0 },
    match: /unit_01 at 12%.*unit_02 at 15%/,
  },
  {
    question: 'Give me a health summary for floor 9 of building East.',
    expected: ['get_health_summary'],
    filters: { building_id: 'East', floor: 9 },
    match: /no matching devices/i,
  },
  {
    question: 'Find the IDs of temperature devices in the Lab.',
    expected: ['find_devices'],
    filters: { ...fleet, search: 'Lab', type: 'temperature' },
    match: /unit_01.*unit_02/,
  },
  {
    question: 'How many devices are on floor 1? Show just the first three.',
    expected: ['find_devices'],
    filters: { ...fleet, floor: 1, search: null, type: null, limit: 3 },
    match: /3 of 21/,
  },
  {
    question: 'Find all devices matching serial number SN-03.',
    expected: ['find_devices'],
    filters: { ...fleet, search: 'SN-03', type: null },
    match: /unit_03/,
  },
  {
    question: 'Which room and floor is unit_03 in?',
    expected: ['get_device'],
    filters: { device_id: 'unit_03' },
    match: /floor 0.*Lobby/,
  },
  {
    question: 'What is the battery percentage for unit_01?',
    expected: ['get_device'],
    filters: { device_id: 'unit_01' },
    match: /battery 12%/i,
  },
  {
    question: 'What is the recorded error count for unit_02?',
    expected: ['get_device'],
    filters: { device_id: 'unit_02' },
    match: /recorded errors.*3/i,
  },
  {
    question:
      'How many flagged readings were recorded across the entire dataset in the last 24 hours?',
    expected: ['get_anomalies'],
    filters: flags,
    hours: 24,
    match: /of 3 matching flagged readings/,
  },
  {
    question:
      'How many stored anomaly flags were there on floor 0 in building East over the last day?',
    expected: ['find_devices', 'get_anomalies'],
    filters: {
      device_ids: ['unit_01', 'unit_02', 'unit_03'],
      min_score: null,
      device_search: { ...floorZero, search: null, type: null, limit: 20 },
    },
    hours: 24,
    match: /of 2 matching flagged readings/,
  },
  {
    question:
      'How many stored flags had scores of at least 0.90 in the last 24 hours across the dataset?',
    expected: ['get_anomalies'],
    filters: { ...flags, min_score: 0.9 },
    hours: 24,
    match: /of 1 matching flagged reading/,
  },
  {
    question: 'Were any anomalies recorded for unit_03 in the past day?',
    expected: ['get_anomalies'],
    filters: { ...flags, device_ids: ['unit_03'] },
    hours: 24,
    match: /no stored flags/i,
  },
  {
    question:
      'Show the most recent flagged reading for unit_02 in the last 24 hours, with its source and validity.',
    expected: ['get_anomalies'],
    filters: { ...flags, device_ids: ['unit_02'] },
    hours: 24,
    match: /55 celsius.*simulation, invalid/,
  },
  {
    question: 'How many readings were stored for unit_01 in the last hour?',
    expected: ['get_readings_window'],
    filters: { device_id: 'unit_01' },
    hours: 1,
    match: /of 2 matching readings/,
  },
  {
    question: 'What was the earliest reading from unit_03 in the last hour? Include the unit.',
    expected: ['get_readings_window'],
    filters: { device_id: 'unit_03' },
    hours: 1,
    match: /48 percent/,
  },
  {
    question: 'Show just the first reading for unit_01 from the past hour, including its value.',
    expected: ['get_readings_window'],
    filters: { device_id: 'unit_01', limit: 1 },
    hours: 1,
    match: /21 celsius/,
  },
  {
    question: 'Does unit_05 have readings from the last 12 hours?',
    expected: ['get_readings_window'],
    filters: { device_id: 'unit_05' },
    hours: 12,
    match: /no readings matched/i,
  },
];
