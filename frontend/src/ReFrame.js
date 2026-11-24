import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Alert, AppBar, Box, Button, Chip, Container, LinearProgress,
  MenuItem, Paper, Stack, Table, TableBody, TableCell, TableContainer,
  TableHead, TableRow, TextField, Toolbar, Typography,
} from '@mui/material';
import { ThemeContextProvider } from './hooks/ThemeContext';
import { ConfigProvider, useConfig } from './hooks/ConfigContext';
import './App.css';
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
    <TableContainer sx={{ '@media print': { overflow: 'visible' } }}>
      <Table size="small" aria-label="ReFrame test cases">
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
  const { config } = useConfig();
  const { type, color, image } = config.background;
  const backgroundSx = type === 'image' && image
    ? { backgroundImage: `url(${image})`, backgroundSize: 'cover', backgroundPosition: 'center', backgroundAttachment: 'fixed' }
    : type === 'color' ? { backgroundColor: color } : {};
  const selectedIndex = Math.max(0, sessions.findIndex(({ id }) => id === selectedId));
  const run = sessions[selectedIndex];
  const tests = run?.tests;
  const runId = run?.id || '';
  useEffect(() => {
    setSelectedId(runId);
    setProfile('all');
  }, [runId]);
  const baselines = useMemo(() => previousMetrics(sessions, selectedIndex), [sessions, selectedIndex]);
  const profiles = useMemo(() => Array.from(new Set((tests || []).flatMap(testProfiles)))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true })), [tests]);
  const counts = useMemo(() => resultCounts(tests || []), [tests]);
  const selectedProfile = profiles.includes(profile) ? profile : 'all';
  const search = query.trim().toLowerCase();
  const visible = (tests || []).filter((test) =>
    (status === 'all' || test.result === status)
    && (selectedProfile === 'all' || testProfiles(test).includes(selectedProfile))
    && [test.name, test.description, test.system, test.partition, test.environment, test.jobId]
      .join(' ').toLowerCase().includes(search));
  const passed = counts.get('pass') || 0;
  const failed = counts.get('fail') || 0;
  const summary = run ? [
    ['Test cases', tests.length], ['Passed', passed], ['Failed', failed],
    ['Aborted', counts.get('abort') || 0],
    ['Pass rate', passed + failed ? `${Math.round(100 * passed / (passed + failed))}%` : '—'],
  ] : [];

  return (
    <Box sx={{
      minHeight: '100vh', bgcolor: 'background.default', color: 'text.primary', ...backgroundSx,
      '@media print': {
        bgcolor: 'white', backgroundImage: 'none', color: 'black',
        '& .MuiPaper-root': { bgcolor: 'white', backgroundImage: 'none', color: 'black', boxShadow: 'none' },
        '& .MuiTypography-root, & .MuiTableCell-root, & .MuiTableCell-root *': { color: 'black' },
      },
    }}>
      <AppBar position="static" sx={noPrint}>
        <Toolbar className="app-toolbar" sx={{ gap: 2, flexWrap: 'wrap', py: 1 }}>
          <Button component={Link} to="/" color="inherit">Dashboard</Button>
          <Typography variant="h6">ReFrame</Typography>
          <ReFrameActivityFilter dates={dates} range={range} onChange={setRange} refreshCount={activityRefresh} />
          <Stack direction="row" spacing={1} sx={{ ml: 'auto', flexShrink: 0 }}>
            <Button color="inherit" disabled={!run} onClick={() => window.print()}>Print report</Button>
            <Button color="inherit" disabled={loading} onClick={() => {
              refresh();
              usage.retry();
              setActivityRefresh((count) => count + 1);
            }}>Refresh</Button>
          </Stack>
        </Toolbar>
      </AppBar>
      <Container component="main" maxWidth="xl" sx={{ py: 3, '@media print': { p: 0 } }}>
        <Stack spacing={2.5}>
          <Stack direction={{ xs: 'column', sm: 'row' }} gap={1} justifyContent="space-between" alignItems={{ sm: 'center' }}>
            <Typography component="h1" variant="h4">ReFrame Test Results</Typography>
            {updatedAt && (
              <Typography variant="body2" color="text.secondary" sx={noPrint}>
                Updated {updatedAt.toLocaleTimeString()}
              </Typography>
            )}
          </Stack>
          <Box sx={{
            display: 'grid', gap: 2.5, alignItems: 'start',
            gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'minmax(0, 2fr) minmax(350px, 1fr)' },
            '@media print': { gridTemplateColumns: 'minmax(0, 1fr)' },
          }}>
            <Stack spacing={2.5} sx={{ minWidth: 0 }}>
              {error && <Alert severity="error" sx={noPrint}>{error}{updatedAt && ' Showing the last loaded results.'}</Alert>}
              {loading && <LinearProgress aria-label="Loading ReFrame results" sx={noPrint} />}
              {!run && !loading && !error && <Alert severity="info">No ReFrame runs found.</Alert>}
              {run && (
                <>
                  <Paper variant="outlined" sx={{ p: 2.5 }}>
                    <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" gap={2}>
                      <Box>
                        <Typography component="h2" variant="h5">{run.hostname || 'HPC test run'}</Typography>
                        <Typography variant="body2" sx={{ mt: 0.75 }} color="text.secondary">
                          {formatRunDate(run.startedAt)} · {formatDuration(run.duration)} · {run.version ? `ReFrame ${run.version}` : 'ReFrame'} · Run {run.id.slice(0, 8)}
                        </Typography>
                      </Box>
                      <TextField select label="Run history" value={run.id} size="small" sx={{ minWidth: 240, maxWidth: '100%', ...noPrint }}
                        onChange={(event) => setSelectedId(event.target.value)}>
                        {sessions.map((session) => (
                          <MenuItem key={session.id} value={session.id}>
                            {formatRunDate(session.startedAt)} · {session.id.slice(0, 8)}
                          </MenuItem>
                        ))}
                      </TextField>
                    </Stack>
                  </Paper>
                  <Box component="section" aria-label="Selected run summary" sx={{
                    display: 'grid', gap: 1.5,
                    gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', sm: 'repeat(5, minmax(0, 1fr))' },
                    '@media print': { gridTemplateColumns: 'repeat(5, minmax(0, 1fr))' },
                  }}>
                    {summary.map(([label, value]) => (
                      <Paper variant="outlined" key={label} sx={{ p: 2 }}>
                        <Typography variant="body2" color="text.secondary">{label}</Typography>
                        <Typography variant="h4" component="div">{value}</Typography>
                      </Paper>
                    ))}
                  </Box>
                </>
              )}
              <UniqnameUsage usage={usage} />
              <ReFrameSchoolUsage period={period} sampleEnd={usage.data?.end} usageError={usage.error} />
              {run && (
                <>
                  <RunHistory sessions={sessions} selectedId={run.id} onSelect={setSelectedId} />
                  <PartitionHealth tests={tests} />
                  <Paper component="section" variant="outlined" aria-labelledby="reframe-test-cases">
                    <Stack sx={{ p: 2 }} gap={2}>
                      <Typography id="reframe-test-cases" component="h2" variant="h6">
                        Test cases <Typography component="span" color="text.secondary">({visible.length} of {tests.length})</Typography>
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
                      </Stack>
                    </Stack>
                    <ResultTable tests={visible} baselines={baselines} />
                  </Paper>
                </>
              )}
            </Stack>
            <SoftwareUsage usage={usage} />
          </Box>
        </Stack>
      </Container>
    </Box>
  );
}

export default function ReFrame() {
  return (
    <ConfigProvider>
      <ThemeContextProvider>
        <ReFrameContent />
      </ThemeContextProvider>
    </ConfigProvider>
  );
}
