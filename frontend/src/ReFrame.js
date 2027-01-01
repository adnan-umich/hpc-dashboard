import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Alert, Box, Button, Chip, CssBaseline, LinearProgress,
  MenuItem, Paper, Stack, Table, TableBody, TableCell, TableContainer,
  TableHead, TableRow, TextField, ThemeProvider, Typography, createTheme,
} from '@mui/material';
import './ReFrame.css';
import ReFrameRunMap from './ReFrameRunMap';
import ReFrameOutcomeGrid from './ReFrameOutcomeGrid';
import ReFrameCluster from './ReFrameCluster';
import useReFrameCluster from './hooks/useReFrameCluster';
import useReFrame from './hooks/useReFrame';
import ReFrameActivityFilter, { activityDates, formatActivityDate } from './ReFrameActivityFilter';
import ReFrameSchoolUsage from './ReFrameSchoolUsage';
import { PartitionHealth, RunHistory, SoftwareUsage, UniqnameUsage, useSoftwareUsage } from './ReFrameInsights';
import {
  formatDuration, formatRunDate, performanceComparisons, previousMetrics,
  resultCounts, resultLabels, testProfiles,
} from './reframeMetrics';

const resultColors = { pass: 'success', fail: 'error', abort: 'warning' };
const noPrint = { '@media print': { display: 'none' } };

function ResultTable({ tests, baselines }) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Test case results"
      sx={{ maxHeight: 480, '@media print': { overflow: 'visible', maxHeight: 'none' } }}>
      <Table stickyHeader size="small" aria-label="ReFrame test cases">
        <TableHead>
          <TableRow>
            <TableCell>Test case</TableCell>
            <TableCell>Result</TableCell>
            <TableCell>Partition</TableCell>
            <TableCell>Performance vs. prior run</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {tests.map((test, index) => {
            const metrics = performanceComparisons(test, baselines);
            const result = Object.hasOwn(resultLabels, test.result)
              ? resultLabels[test.result] : test.result.replace(/[_-]/g, ' ');
            const color = Object.hasOwn(resultColors, test.result) ? resultColors[test.result] : 'default';
            return (
              <TableRow key={`${test.id}-${index}`} sx={{ verticalAlign: 'top', breakInside: 'avoid' }}>
                <TableCell component="th" scope="row" sx={{ width: '42%', overflowWrap: 'anywhere' }}>
                  <Typography variant="body2" fontWeight={600}>{test.name}</Typography>
                  {test.description && test.description !== test.name && (
                    <Typography variant="body2" color="text.secondary">{test.description}</Typography>
                  )}
                  {test.result === 'fail' && (
                    <Box sx={{ color: 'text.secondary', typography: 'body2' }}>
                      {test.failReason && <div>Reason: {test.failReason}</div>}
                      {test.hashCode && <div>Hash: {test.hashCode}</div>}
                      {test.outputDir && <div>Output: {test.outputDir}</div>}
                    </Box>
                  )}
                </TableCell>
                <TableCell><Chip label={result} color={color} variant="outlined" size="small" /></TableCell>
                <TableCell>{test.partition || '—'}</TableCell>
                <TableCell>
                  {metrics.length ? metrics.map((metric) => (
                    <Box key={metric.key} sx={{ mb: 0.5, overflowWrap: 'anywhere' }}>
                      <Typography variant="body2" fontWeight={600}>{metric.name}</Typography>
                      {metric.value}{' '}
                      <Box component="span" title={metric.previous && `Previous: ${metric.previous}`} sx={{ color: metric.color }}>
                        ({metric.change})
                      </Box>
                    </Box>
                  )) : '—'}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      {!tests.length && <Typography sx={{ p: 2 }} color="text.secondary">No test cases match the current filters.</Typography>}
    </TableContainer>
  );
}

const deskTheme = createTheme({
  palette: {
    mode: 'dark',
    primary: { main: '#ffb65c' },
    success: { main: '#d6dccb' },
    error: { main: '#ff785d' },
    warning: { main: '#ffb65c' },
    background: { default: '#080908', paper: '#10110f' },
    text: { primary: '#eee9dd', secondary: '#b6b0a2' },
    divider: '#332f27',
  },
  typography: { fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace' },
  shape: { borderRadius: 0 },
  components: {
    MuiTypography: { styleOverrides: { h6: { fontSize: '0.86rem', textTransform: 'uppercase', letterSpacing: '0.08em' }, body2: { fontSize: '0.78rem' } } },
    MuiTableCell: { styleOverrides: { sizeSmall: { fontSize: '0.76rem', padding: '6px 8px' }, head: { color: '#c0aa8b' } } },
  },
});

function ReFrameContent() {
  const { sessions, updatedAt, loading, error, refresh } = useReFrame();
  const [dates] = useState(activityDates);
  const [range, setRange] = useState([7, 13]);
  const [activityRefresh, setActivityRefresh] = useState(0);
  const start = dates[range[0]];
  const end = dates[range[1]];
  const period = new URLSearchParams({ start, end }).toString();
  const rangeLabel = start === end ? formatActivityDate(start) : `${formatActivityDate(start)}–${formatActivityDate(end)}`;
  const usage = useSoftwareUsage(period, rangeLabel);
  const [selectedId, setSelectedId] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [profile, setProfile] = useState('all');
  const [cluster, setCluster] = useState('greatlakes');
  const [partition, setPartition] = useState('all');
  const telemetry = useReFrameCluster(cluster);
  const selectedIndex = Math.max(0, sessions.findIndex(({ id }) => id === selectedId));
  const run = sessions[selectedIndex];
  const tests = run?.tests;
  const runId = run?.id || '';
  useEffect(() => {
    setProfile('all');
    setPartition('all');
  }, [runId]);
  const baselines = useMemo(() => previousMetrics(sessions, selectedIndex), [sessions, selectedIndex]);
  const profiles = useMemo(() => Array.from(new Set((tests || []).flatMap(testProfiles)))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true })), [tests]);
  const counts = useMemo(() => resultCounts(tests || []), [tests]);
  const selectedProfile = profiles.includes(profile) ? profile : 'all';
  const search = query.trim().toLowerCase();
  const visible = (tests || []).filter((test) =>
    (status === 'all' || test.result === status)
    && (partition === 'all' || (test.partition || 'Unspecified') === partition)
    && (selectedProfile === 'all' || testProfiles(test).includes(selectedProfile))
    && [test.name, test.description, test.system, test.partition, test.environment, test.jobId]
      .join(' ').toLowerCase().includes(search));
  const passed = counts.get('pass') || 0;
  const failed = counts.get('fail') || 0;
  const summary = run ? [
    ['Test cases', tests.length], ['Passed', passed, 'pass'], ['Failed', failed, 'fail'],
    ['Aborted', counts.get('abort') || 0, 'abort'],
    ['Pass rate', passed + failed ? `${Math.round(100 * passed / (passed + failed))}%` : '—'],
  ] : [];

  function refreshDesk() {
    refresh();
    telemetry.refresh();
    usage.retry();
    setActivityRefresh((count) => count + 1);
  }

  return (
    <main className="rf-desk">
      <header className="rf-top">
        <div className="rf-brand">
          <span className="rf-mark" aria-hidden="true">⬡</span>
          <div>
            <Link to="/">← Dashboard</Link>
            <h1><span>ReFrame</span> HPC operations</h1>
          </div>
        </div>
        <dl className="rf-summary" aria-label="Selected run summary">
          {summary.map(([label, value, tone]) => (
            <div key={label} data-tone={tone}><dt>{label}</dt><dd>{value.toLocaleString()}</dd></div>
          ))}
        </dl>
        <div className="rf-actions">
          <button onClick={refreshDesk} disabled={loading}>Refresh</button>
          <button onClick={() => window.print()} disabled={!run}>Print report</button>
        </div>
      </header>
      <div className="rf-feed" role="status">
        <span className={error ? 'rf-feed-state rf-feed-error' : 'rf-feed-state'}>
          {error ? 'FEED UNAVAILABLE' : loading ? 'SYNCING' : 'AUTO REFRESH'}
        </span>
        <span>{error || 'Run results and cluster feeds refresh every 60 seconds'}</span>
        {updatedAt && <time dateTime={updatedAt.toISOString()}>
          Last results fetch {updatedAt.toLocaleTimeString('en-US', { timeZone: 'America/Detroit', hour12: false })} ET
        </time>}
      </div>
      {error && updatedAt && <Alert severity="warning">Showing the last successfully loaded ReFrame results.</Alert>}
      {!run && !loading && !error && <Alert severity="info">No ReFrame runs found.</Alert>}
      <div className="rf-overview">
        <aside className="rf-panel rf-run">
          <header className="rf-panel-header"><h2>Selected run</h2></header>
          <div className="rf-panel-body">
            {run ? <>
              <strong>{run.hostname || 'HPC test run'}</strong>
              <p>{formatRunDate(run.startedAt)}</p>
              <dl className="rf-readings">
                <div><dt>Run ID</dt><dd>{run.id.slice(0, 8)}</dd></div>
                <div><dt>Duration</dt><dd>{formatDuration(run.duration)}</dd></div>
                <div><dt>Version</dt><dd>{run.version || '—'}</dd></div>
              </dl>
              <TextField select label="Run history" value={run.id} size="small" fullWidth
                onChange={(event) => setSelectedId(event.target.value)} sx={{ mt: 0.5, ...noPrint }}>
                {sessions.map((session) => <MenuItem key={session.id} value={session.id}>
                  {formatRunDate(session.startedAt)} · {session.id.slice(0, 8)}
                </MenuItem>)}
              </TextField>
              <a className="rf-jump" href="#reframe-test-cases">Inspect test cases ↓</a>
            </> : <p className="rf-muted">{loading ? 'Loading run results…' : 'No run available.'}</p>}
          </div>
          {run && <PartitionHealth tests={tests} />}
        </aside>
        {run ? <ReFrameRunMap tests={tests} selection={partition} onSelect={setPartition} /> :
          <section className="rf-panel rf-map-empty">
            <h2>ReFrame run map</h2>
            {loading ? <LinearProgress aria-label="Loading ReFrame results" /> : <p>Run data is unavailable.</p>}
          </section>}
        <ReFrameCluster cluster={cluster} onChange={setCluster} health={telemetry.health} availability={telemetry.availability} />
        {run && <div className="rf-run-insights">
          <ReFrameOutcomeGrid sessions={sessions} selectedId={run.id} onSelect={setSelectedId} />
          <RunHistory sessions={sessions} selectedId={run.id} onSelect={setSelectedId} />
        </div>}
      </div>
      <div className="rf-analysis">
        <section className="rf-panel rf-activity">
          <header className="rf-panel-header"><h2>Slurm module activity</h2></header>
          <ReFrameActivityFilter dates={dates} range={range} onChange={setRange} refreshCount={activityRefresh} />
        </section>
      </div>
      {run && <Paper className="rf-results" component="section" variant="outlined" aria-labelledby="reframe-test-cases">
        <Stack sx={{ p: 1.5 }} gap={1.5}>
          <Typography id="reframe-test-cases" component="h2" variant="h6">
            Test cases <Typography component="span" variant="body2" color="text.secondary">({visible.length} of {tests.length})</Typography>
          </Typography>
          <Stack sx={noPrint} direction={{ xs: 'column', md: 'row' }} gap={1.5}>
            <TextField label="Search tests" type="search" size="small" value={query}
              onChange={(event) => setQuery(event.target.value)} sx={{ flex: 1 }} />
            <TextField select label="Result" value={status} size="small" onChange={(event) => setStatus(event.target.value)} sx={{ minWidth: 150 }}>
              <MenuItem value="all">All results</MenuItem>
              {Object.entries(resultLabels).map(([key, label]) => <MenuItem key={key} value={key}>{label}</MenuItem>)}
            </TextField>
            <TextField select label="Profile parameter" value={selectedProfile} size="small"
              onChange={(event) => setProfile(event.target.value)} sx={{ minWidth: 180, maxWidth: { md: '40%' } }}>
              <MenuItem value="all">All profiles</MenuItem>
              {profiles.map((label) => <MenuItem key={label} value={label}>{label}</MenuItem>)}
            </TextField>
            {partition !== 'all' && <Button onClick={() => setPartition('all')}>Clear partition · {partition}</Button>}
          </Stack>
        </Stack>
        <ResultTable tests={visible} baselines={baselines} />
      </Paper>}
      <div className="rf-usage">
        <UniqnameUsage usage={usage} />
        <ReFrameSchoolUsage period={period} sampleEnd={usage.data?.end} usageError={usage.error} />
        <SoftwareUsage usage={usage} />
      </div>
    </main>
  );
}

export default function ReFrame() {
  return (
    <ThemeProvider theme={deskTheme}>
      <CssBaseline />
      <ReFrameContent />
    </ThemeProvider>
  );
}
