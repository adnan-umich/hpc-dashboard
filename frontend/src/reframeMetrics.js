export const resultLabels = {
  pass: 'Passed',
  fail: 'Failed',
  abort: 'Aborted',
  xfail: 'Expected fail',
  skip: 'Skipped',
};

export const testProfiles = ({ name }) =>
  Array.from(name.matchAll(/%([A-Za-z_]\w*)=(.*?)(?=\s+%[A-Za-z_]\w*=|$)/g),
    ([, parameter, value]) => `%${parameter}=${value.trim()}`);

export const resultCounts = (tests) => {
  const counts = new Map();
  for (const { result } of tests) counts.set(result, (counts.get(result) || 0) + 1);
  return counts;
};

const comparisonKey = ({ name, system, partition, environment }) =>
  JSON.stringify([name, system, partition, environment]);

export function previousMetrics(sessions, selectedIndex) {
  const baselines = new Map();
  for (const { tests } of sessions.slice(selectedIndex + 1)) {
    for (const test of tests) {
      const key = comparisonKey(test);
      if (!baselines.has(key)) baselines.set(key, new Map());
      const metrics = baselines.get(key);
      for (const [metric, values] of Object.entries(test.perfValues)) {
        if (Array.isArray(values) && Number.isFinite(values[0]) && !metrics.has(metric)) {
          metrics.set(metric, values);
        }
      }
    }
  }
  return baselines;
}

const formatNumber = new Intl.NumberFormat(undefined, { maximumSignificantDigits: 5 });
const formatMetric = (value, unit) => [formatNumber.format(value), unit].filter(Boolean).join(' ');

export function performanceComparisons(test, baselines) {
  const previous = baselines.get(comparisonKey(test));
  return Object.entries(test.perfValues).flatMap(([key, values]) => {
    if (!Array.isArray(values) || !Number.isFinite(values[0])) return [];

    const [value] = values;
    const unit = values[4] || '';
    const name = key.slice(key.lastIndexOf(':') + 1);
    const metric = { key, name, value: formatMetric(value, unit), color: 'text.secondary' };
    const baseline = previous?.get(key);
    if (!baseline) return [{ ...metric, change: previous ? 'No previous value' : 'No previous run' }];

    const [priorValue] = baseline;
    const priorUnit = baseline[4] || '';
    metric.previous = formatMetric(priorValue, priorUnit);
    if (priorUnit !== unit) return [{ ...metric, change: 'Unit changed' }];
    if (priorValue === 0) return [{ ...metric, change: 'New baseline' }];

    const change = 100 * ((value - priorValue) / Math.abs(priorValue));
    metric.change = `${change > 0 ? '+' : ''}${change.toFixed(1)}%`;
    const lowerIsBetter = /latency|elapsed|seconds|duration|time|wait/i.test(name);
    const higherIsBetter = /bandwidth|throughput|rate/i.test(name);
    if (change && (lowerIsBetter || higherIsBetter)) {
      const improved = lowerIsBetter ? change < 0 : change > 0;
      metric.color = improved ? 'success.main' : 'error.main';
    }
    return [metric];
  });
}

const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export const formatRunDate = (timestamp) => timestamp ? dateTime.format(timestamp * 1000) : '—';

export function formatDuration(seconds) {
  if (seconds <= 0) return '—';
  if (seconds < 60) return `${seconds.toFixed(1)}s`;
  const totalSeconds = Math.round(seconds);
  const minutes = Math.floor(totalSeconds / 60);
  return minutes < 60
    ? `${minutes}m ${totalSeconds % 60}s`
    : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}
