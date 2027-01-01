import React from 'react';
import { formatRunDate } from './reframeMetrics';

export default function ReFrameOutcomeGrid({ sessions, selectedId, onSelect }) {
  const runs = sessions.slice(0, 12).reverse().map(({ id, startedAt, tests }) => {
    const partitions = new Map();
    for (const test of tests) {
      const name = test.partition || 'Unspecified';
      if (!partitions.has(name)) partitions.set(name, { total: 0, fail: 0, abort: 0 });
      const counts = partitions.get(name);
      counts.total += 1;
      counts.fail += Number(test.result === 'fail');
      counts.abort += Number(test.result === 'abort');
    }
    return { id, startedAt, partitions };
  });
  const partitions = [...new Set(runs.flatMap((run) => [...run.partitions.keys()]))].sort();
  if (!partitions.length) return null;

  return <section className="rf-panel">
    <header className="rf-panel-header"><h2>Partition outcome heatmap</h2><span>Oldest → newest</span></header>
    <div className="rf-outcome-grid">
      <table aria-label="Failed and aborted tests by partition and run">
        <thead><tr>
          <th scope="col">Partition</th>
          {runs.map((run, index) => <th key={run.id} scope="col" title={formatRunDate(run.startedAt)}>{index + 1}</th>)}
        </tr></thead>
        <tbody>{partitions.map((name) => <tr key={name}>
          <th scope="row">{name}</th>
          {runs.map((run) => {
            const counts = run.partitions.get(name);
            if (!counts) return <td key={run.id} aria-label="No tests">—</td>;
            const { total, fail, abort } = counts;
            const label = `${name} · ${formatRunDate(run.startedAt)} · ${fail} failed, ${abort} aborted, ${total} tests`;
            const color = fail ? '255, 112, 78' : abort ? '255, 182, 92' : '182, 183, 169';
            const intensity = fail || abort ? 0.18 + 0.34 * (fail + abort) / total : 0.09;
            return <td key={run.id}>
              <button onClick={() => onSelect(run.id)} aria-pressed={run.id === selectedId}
                aria-label={label} title={label} style={{ background: `rgba(${color}, ${intensity})` }}>
                {fail + abort}
              </button>
            </td>;
          })}
        </tr>)}</tbody>
      </table>
    </div>
  </section>;
}
