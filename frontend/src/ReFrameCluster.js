import React from 'react';
import { MenuItem, TextField } from '@mui/material';
import { reframeClusters } from './hooks/useReFrameCluster';

const readings = {
  cpu_percent: 'CPU usage',
  memory_usage_gb: 'Memory (GB)',
  thread_count: 'Threads',
};

const formatNumber = (value) => value.toLocaleString(undefined, { maximumFractionDigits: 2 });
const formatTime = (date) => date.toLocaleTimeString('en-US', { timeZone: 'America/Detroit', hour12: false });

function FeedStatus({ title, feed }) {
  return <p className={feed?.error ? 'rf-error' : 'rf-muted'}>
    {title} · {feed?.error ? 'Unavailable' : feed?.updatedAt ? 'Fetched' : 'Loading'}
    {feed?.updatedAt && ` · ${formatTime(feed.updatedAt)} ET`}
    {feed?.error && feed.updatedAt && ' · Showing last reading'}
  </p>;
}

export default function ReFrameCluster({ cluster, onChange, health, availability }) {
  const { idle = {}, mixed = {} } = availability?.data || {};
  const partitions = [...new Set([...Object.keys(idle), ...Object.keys(mixed)])].sort();
  const meters = Object.entries(health?.data || {});
  return (
    <section className="rf-panel rf-cluster">
      <header className="rf-panel-header"><h2>Cluster telemetry</h2></header>
      <div className="rf-panel-body">
        <TextField select label="Cluster" value={cluster} size="small" fullWidth
          onChange={(event) => onChange(event.target.value)} sx={{ mt: 0.5 }}>
          {Object.entries(reframeClusters).map(([id, label]) => <MenuItem key={id} value={id}>{label}</MenuItem>)}
        </TextField>
        <FeedStatus title="Shim health" feed={health} />
        {health?.data && !meters.length && <p className="rf-muted">No health readings returned.</p>}
        {meters.length > 0 && <dl className="rf-readings">
          {meters.map(([key, value]) => <div key={key}>
            <dt>{readings[key] || key}</dt><dd>{formatNumber(value)}{key === 'cpu_percent' && '%'}</dd>
          </div>)}
        </dl>}
        <FeedStatus title="Node availability" feed={availability} />
        {availability?.data && !partitions.length && <p className="rf-muted">No idle or mixed nodes reported.</p>}
        {partitions.length > 0 && <table>
          <thead><tr><th>Partition</th><th>Idle</th><th>Mixed</th></tr></thead>
          <tbody>{partitions.map((name) => <tr key={name}>
            <th scope="row">{name}</th><td>{formatNumber(idle[name] ?? 0)}</td><td>{formatNumber(mixed[name] ?? 0)}</td>
          </tr>)}</tbody>
        </table>}
      </div>
    </section>
  );
}
