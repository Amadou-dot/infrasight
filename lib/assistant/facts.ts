import type { Evidence, Fact } from './answer';
import { ToolError, type ToolData } from './contracts';
import { checkEvidenceFreshness, type AnyExecutedRead, type Population } from './evidence';

const warnings: Record<string, string> = {
  UNKNOWN_FRESHNESS: 'The source freshness is unknown.',
  COHORT_FRESHNESS_LIMITED: 'The freshness of the device search is uncertain.',
  EMPTY_COHORT: 'No matching devices were found.',
  DEVICE_LIST_PARTIAL: 'This device list is partial. Narrow the search for a complete list.',
  HEALTH_SCORE_IS_STATUS_RATIO:
    'The health score measures stored active status. Check last contact separately.',
  HEALTH_CATEGORY_COUNTS_OVERLAP: 'Issue categories can overlap. Use the distinct device count.',
  HEALTH_DEVICE_LISTS_ARE_SAMPLES: 'Each issue list is an unranked sample of up to 10 devices.',
  COHORT_AS_OF_DEVICE_SEARCH: 'Device membership reflects the earlier inventory search.',
  RETENTION_DOES_NOT_PROVE_COMPLETE_COVERAGE:
    'The seven-day retention window can have gaps in coverage.',
  READING_ROWS_PARTIAL: 'The sample is partial and starts with the earliest readings.',
  ANOMALY_ROWS_PARTIAL: 'The sample is partial and starts with the newest flagged readings.',
  RETURNED_ROWS_SIMULATED: 'Some or all returned readings come from simulation.',
  MIXED_READING_SOURCES: 'The returned readings have mixed sources.',
  RETURNED_ROW_INVALID: 'At least one returned reading is invalid.',
  ANOMALY_SCORE_NOT_FAILURE_PROBABILITY:
    'Scores are uncalibrated. They cannot predict the probability of failure.',
  ANOMALY_SCOPE_MAY_INCLUDE_DELETED_OR_MISSING_DEVICES:
    'Dataset totals can include readings from deleted or missing devices.',
};

function describeScope(population: Population): string {
  switch (population.kind) {
    case 'dataset':
      return 'Entire dataset';
    case 'device':
      return `Device ${population.device_id}`;
    case 'device_subset':
      return population.device_ids.length === 1
        ? `Device subset (${population.device_ids[0]})`
        : `Device subset (${population.device_ids.length})`;
    case 'filtered_devices':
    case 'location': {
      const labels = [];
      if (population.building_id !== null) labels.push(`Building ${population.building_id}`);
      if (population.floor !== null)
        labels.push(`${labels.length ? 'floor' : 'Floor'} ${population.floor}`);
      if (population.kind === 'filtered_devices') {
        if (population.type) labels.push(`${population.type} devices`);
        if (population.search) labels.push(`matching ${JSON.stringify(population.search)}`);
      }
      return labels.join(', ');
    }
  }
}

function describeDevice(row: ToolData<'find_devices'>['rows'][number]) {
  return `${row.id} (${row.serial_number}), ${row.type}, ${row.status}. Building ${row.building_id}, floor ${row.floor}, room ${JSON.stringify(row.room_name)}.`;
}

function percent(value: number | null) {
  return value === null ? 'unknown' : `${value}%`;
}

function describeReading(row: ToolData<'get_readings_window'>['rows'][number]) {
  const quality = row.is_valid ? 'valid' : 'invalid';
  const flag = row.is_anomaly ? 'flagged' : 'unflagged';
  return `${row.device_id} recorded ${row.value} ${row.unit} (${row.type}) at ${row.timestamp} (${row.source}, ${quality}, ${flag}, anomaly score ${row.anomaly_score ?? 'unknown'}).`;
}

function describeHealth(data: ToolData<'get_health_summary'>) {
  if (!data.total_devices) return ['No matching devices.'];
  const { offline, low_battery, error } = data;
  const subject =
    data.devices_with_issues === 1
      ? '1 distinct device meets'
      : `${data.devices_with_issues} distinct devices meet`;
  return [
    `${data.active_devices} of ${data.total_devices} device${data.total_devices === 1 ? '' : 's'} ${data.active_devices === 1 ? 'is' : 'are'} marked active. The rounded score is ${data.health_score}%.`,
    `${subject} at least one issue condition. Counts by condition are ${offline.count} last seen over ${offline.threshold_minutes} minutes ago, ${low_battery.count} below ${low_battery.threshold_percent}% battery and ${error.count} with error status.`,
  ];
}

/** Build only from the validated, projected read. No caller-supplied prose or URLs. */
export function buildFacts(read: AnyExecutedRead, id: string) {
  const codes = [...read.limitations];
  checkEvidenceFreshness({ ...read, limitations: codes });
  const limitations = [...new Set(codes)].map(
    code => `[${id}] ${warnings[code] ?? 'Source data may be incomplete.'}`
  );
  const facts: Fact[] = [];
  const details: string[] = [];
  const evidence: Evidence = {
    id,
    source: read.route,
    href: read.href,
    scope: describeScope(read.population),
    computedAt: codes.includes('UNKNOWN_FRESHNESS') ? null : read.snapshot.computedAt,
    retrievedAt: read.snapshot.retrievedAt,
    filters: { ...read.filters },
    details,
  };
  // Keep the selectable summaries small. The evidence drawer can show every projected row.
  function addFact(text: string) {
    facts.push({ id: `${id}.${facts.length + 1}`, evidenceId: id, text });
  }
  function add(text: string) {
    addFact(text);
    details.push(text);
  }
  function sample(label: string, rows: string[]) {
    if (!rows.length) return;
    add(`${label} · ${rows.slice(0, 3).join(', ')}.`);
    for (const row of rows.slice(3)) details.push(`${label} · ${row}.`);
  }

  switch (read.name) {
    case 'get_health_summary': {
      const data = read.snapshot.data;
      const asOf = Date.parse(evidence.computedAt ?? evidence.retrievedAt);
      const offlineBefore = asOf - data.offline.threshold_minutes * 60_000;
      if (
        data.low_battery.sample.some(
          row => row.battery_level >= data.low_battery.threshold_percent
        ) ||
        data.offline.sample.some(row => Date.parse(row.last_seen) >= offlineBefore)
      )
        throw new ToolError('INVALID_RESULT');
      describeHealth(data).forEach(add);
      sample(
        'Offline sample',
        data.offline.sample.map(row => `${row.id} last seen ${row.last_seen}`)
      );
      sample(
        'Low battery sample',
        data.low_battery.sample.map(row => `${row.id} at ${row.battery_level}%`)
      );
      sample(
        'Error sample',
        data.error.sample.map(row => `${row.id} with ${row.error_count} recorded errors`)
      );
      break;
    }
    case 'find_devices': {
      const { total, returned, rows } = read.snapshot.data;
      add(
        total
          ? `Showing ${returned} of ${total} matching device${total === 1 ? '' : 's'}.`
          : 'No matching devices.'
      );
      if (rows.length)
        add(
          `Returned device IDs include ${rows
            .slice(0, 3)
            .map(row => row.id)
            .join(', ')}.`
        );
      details.push(...rows.map(describeDevice));
      break;
    }
    case 'get_device': {
      const data = read.snapshot.data;
      add(describeDevice(data));
      add(
        `Battery ${percent(data.battery_level)}, uptime ${percent(data.uptime_percentage)}, last seen ${data.last_seen ?? 'unknown'}. Recorded errors · ${data.error_count}.`
      );
      break;
    }
    case 'get_anomalies':
    case 'get_readings_window': {
      const { start, end } = read.filters;
      const { total, returned, rows } = read.snapshot.data;
      const anomalies = read.name === 'get_anomalies';
      if (read.resolution) {
        const resolution = read.resolution;
        evidence.filters.device_search = { ...resolution.filters };
        const computed =
          codes.includes('COHORT_FRESHNESS_LIMITED') ||
          (resolution.total === 0 && codes.includes('UNKNOWN_FRESHNESS'))
            ? null
            : resolution.computedAt;
        details.push(
          `Device search matched ${resolution.total} device${resolution.total === 1 ? '' : 's'}. Computed ${computed ?? 'at an unknown time'}, retrieved ${resolution.retrievedAt}.`
        );
        if (resolution.total === 0) {
          add('No matching devices. The assistant skipped the anomaly query.');
          break;
        }
      }
      const name = `${anomalies ? 'flagged ' : ''}reading${total === 1 ? '' : 's'}`;
      const none = anomalies ? 'No stored flags matched' : 'No readings matched';
      const summary = total ? `Showing ${returned} of ${total} matching ${name}` : none;
      add(`${summary} from ${start} through ${end}, inclusive.`);
      if (anomalies) {
        const { by_device, breakdown_limit } = read.snapshot.data;
        limitations.push(`[${id}] Counts can include invalid readings.`);
        if (by_device.length)
          sample(
            `Examples from the top ${breakdown_limit} devices by flag count`,
            by_device.map(
              row =>
                `${row.device_id} (${row.count} flag${row.count === 1 ? '' : 's'}, average score ${row.avg_score ?? 'unknown'})`
            )
          );
      }
      if (anomalies || rows.some(row => row.source === 'sensor'))
        limitations.push(
          `[${id}] Ingest defaults to unflagged, so zero flags cannot rule out problems.`
        );
      if (rows.length) addFact(describeReading(rows[0]));
      for (const row of rows)
        details.push(
          `Reading ${row.id} · ${describeReading(row)} Confidence ${row.confidence_score ?? 'unknown'}.`
        );
      break;
    }
  }
  if (read.name !== 'get_device')
    details.push('Counts and rows can change between separate queries.');
  return { facts, evidence, limitations };
}
