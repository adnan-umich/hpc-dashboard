import React, { useEffect, useState } from 'react';
import {
  Alert, Autocomplete, Box, Button, LinearProgress, Paper, Stack, Table, TableBody,
  TableCell, TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import {
  CartesianGrid, Cell, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis,
} from 'recharts';
import { formatRunDate, resultCounts } from './reframeMetrics';

const passedColor = '#d6dccb';
const amber = '#ffb65c';
const red = '#ff785d';

function Ranking({ title, rows, jobs }) {
  const max = rows[0]?.jobs || 1;
  return (
    <Paper component="section" variant="outlined" sx={{ p: 2, minWidth: 0, breakInside: 'avoid' }}>
      <Typography component="h2" variant="h6">{title}</Typography>
      {rows.length ? (
        <Table size="small" aria-label={title}>
          <TableHead>
            <TableRow>
              <TableCell sx={{ pl: 0 }}>Module</TableCell>
              <TableCell align="right">Jobs</TableCell>
              <TableCell align="right">Share</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.name}>
                <TableCell component="th" scope="row" sx={{ pl: 0, overflowWrap: 'anywhere' }}>
                  {row.name}
                  {row.updateVersion && (
                    <Box component="sup" sx={{ ml: 0.5, color: red, fontWeight: 700, fontSize: '0.7em' }}
                      title={`Newer Spack binary in the configured cache: ${row.updateVersion}`}
                      aria-label={`Update available in the Spack cache: ${row.updateVersion}`}>
                      update
                    </Box>
                  )}
                  <Box aria-hidden="true" sx={{ mt: 0.5, height: 3, width: `${100 * row.jobs / max}%`, bgcolor: amber }} />
                </TableCell>
                <TableCell align="right">{row.jobs.toLocaleString()}</TableCell>
                <TableCell align="right">{Math.round(100 * row.jobs / jobs)}%</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : <Typography color="text.secondary" sx={{ mt: 1 }}>No matching load requests.</Typography>}
    </Paper>
  );
}

export function useSoftwareUsage(period, rangeLabel) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);
  const current = result?.period === period && result?.attempt === attempt ? result : null;

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/reframe/software-usage/?${period}`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    }).then((reply) => {
      if (!reply.ok) throw new Error('Unable to load Slurm software usage.');
      return reply.json();
    }).then((data) => {
      if (!controller.signal.aborted) setResult({ period, attempt, data });
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ period, attempt, error: true });
    });
    return () => controller.abort();
  }, [period, attempt]);

  return {
    rangeLabel, data: current?.data, loading: !current, error: current?.error,
    retry: () => setAttempt((value) => value + 1),
  };
}

export function SoftwareUsage({ usage }) {
  const { rangeLabel, data, loading, error, retry } = usage;
  return (
    <Stack component="aside" aria-label="Slurm software usage" spacing={2} sx={{ minWidth: 0 }}>
      <Paper variant="outlined" sx={{ p: 2, breakInside: 'avoid' }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
          <Typography component="h2" variant="h6">Slurm software usage</Typography>
          <Typography variant="body2" color="text.secondary">{rangeLabel}</Typography>
        </Stack>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
          Explicit module load requests in stored Slurm scripts. Share is the percentage of scanned jobs.
        </Typography>
        {loading && <LinearProgress aria-label="Loading Slurm software usage" sx={{ mt: 2 }} />}
        {error && (
          <Alert severity="warning" sx={{ mt: 2 }}
            action={<Button color="inherit" size="small" onClick={retry}>Retry</Button>}>
            Slurm software usage is unavailable.
          </Alert>
        )}
        {data && (
          <Typography variant="body2" sx={{ mt: 1 }}>
            {data.jobsWithLoads.toLocaleString()} of {data.jobsScanned.toLocaleString()} jobs requested modules
            {data.limited && ' · Most recent 5,000 matching records'}
          </Typography>
        )}
      </Paper>
      {data && <>
        <Ranking title="Module loads" rows={data.modules} jobs={data.jobsScanned} />
        <Ranking title="Compiler loads" rows={data.compilers} jobs={data.jobsScanned} />
      </>}
    </Stack>
  );
}

export function UniqnameUsage({ usage }) {
  const { data, rangeLabel, loading, error } = usage;
  const [selected, setSelected] = useState(null);
  const points = data?.uniqnames || [];
  const match = points.find(({ uniqname }) => uniqname === selected);
  const plotted = match ? [...points.filter((point) => point !== match), match] : points;
  const maxJobs = Math.max(10, ...points.map(({ jobs }) => jobs));

  return (
    <Paper component="section" variant="outlined" sx={{ p: 2, minWidth: 0 }}>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" gap={1}>
        <Box>
          <Typography component="h2" variant="h6">Software usage by uniqname</Typography>
          <Typography variant="body2" color="text.secondary">
            One point per uniqname · {rangeLabel}
            {data?.limited && ' · Most recent 5,000 matching records'}
          </Typography>
        </Box>
        {points.length > 0 && (
          <Autocomplete
            size="small" options={points} value={match || null}
            getOptionLabel={(point) => point.uniqname}
            isOptionEqualToValue={(option, value) => option.uniqname === value.uniqname}
            onChange={(_, point) => setSelected(point?.uniqname || null)}
            renderInput={(params) => <TextField {...params} label="Find a uniqname" />}
            sx={{ minWidth: 200, '@media print': { display: 'none' } }}
          />
        )}
      </Stack>
      {loading && <LinearProgress aria-label="Loading uniqname usage" sx={{ mt: 2 }} />}
      {error && <Typography sx={{ mt: 1 }} color="text.secondary">Slurm software usage is unavailable.</Typography>}
      {data && !points.length && <Typography sx={{ mt: 1 }} color="text.secondary">No sampled jobs had a uniqname.</Typography>}
      {points.length > 0 && (
        <Box role="group" aria-label="Scatter plot of scanned jobs and distinct modules per uniqname" sx={{ height: 340, mt: 2 }}>
          <ResponsiveContainer width="100%" height="100%">
            <ScatterChart margin={{ top: 10, right: 24, bottom: 20, left: 12 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis type="number" dataKey="jobs" name="Scanned jobs" scale="log" domain={[1, maxJobs]}
                allowDataOverflow tick={{ fontSize: 12 }}
                ticks={[1, 10, 100, 1000].filter((tick) => tick <= maxJobs)}
                label={{ value: 'Scanned jobs (log scale)', position: 'insideBottom', offset: -12 }} />
              <YAxis type="number" dataKey="distinctModules" name="Distinct modules" allowDecimals={false}
                tick={{ fontSize: 12 }} label={{ value: 'Distinct modules requested', angle: -90, position: 'insideLeft' }} />
              <Tooltip cursor={{ strokeDasharray: '3 3' }} content={({ active, payload }) => {
                const point = payload?.[0]?.payload;
                return active && point ? (
                  <Paper variant="outlined" sx={{ p: 1.5 }}>
                    <Typography fontWeight={600}>{point.uniqname}</Typography>
                    <Typography variant="body2">{point.jobs} scanned jobs · {point.distinctModules} distinct modules</Typography>
                  </Paper>
                ) : null;
              }} />
              <Scatter data={plotted} fill={passedColor} isAnimationActive={false}>
                {plotted.map(({ uniqname }) => (
                  <Cell key={uniqname} fill={uniqname === match?.uniqname ? amber : passedColor}
                    stroke={uniqname === match?.uniqname ? amber : 'none'} fillOpacity={uniqname === match?.uniqname ? 1 : 0.5} />
                ))}
              </Scatter>
            </ScatterChart>
          </ResponsiveContainer>
        </Box>
      )}
      {match && <Typography variant="body2">{match.uniqname} · {match.jobs} scanned jobs · {match.distinctModules} distinct modules</Typography>}
    </Paper>
  );
}

export function RunHistory({ sessions, selectedId, onSelect }) {
  const recentRuns = recentRunOutcomes(sessions);
  if (!recentRuns.length) return null;
  return (
    <Paper component="section" variant="outlined" sx={{ p: 2 }}>
      <Typography component="h2" variant="h6">Recent run outcomes</Typography>
      <Stack direction="row" gap={2} flexWrap="wrap" sx={{ mt: 0.5 }}>
        {[['Passed', passedColor], ['Failed', red], ['Other', amber]].map(([label, color]) => (
          <Stack key={label} direction="row" alignItems="center" gap={0.75}>
            <Box aria-hidden="true" sx={{ width: 10, height: 10, bgcolor: color }} />
            <Typography variant="body2" color="text.secondary">{label}</Typography>
          </Stack>
        ))}
      </Stack>
      <Box sx={{ display: 'grid', gridTemplateColumns: `repeat(${recentRuns.length}, minmax(23px, 1fr))`, mt: 1, overflowX: 'auto' }}>
        {recentRuns.map(({ id, date, pass, fail, other, total }) => (
          <Button key={id} title={`${date} · ${pass} passed · ${fail} failed · ${other} other`}
            aria-label={`${date}, ${pass} passed, ${fail} failed, ${other} other`}
            aria-pressed={id === selectedId} onClick={() => onSelect(id)}
            sx={{ minWidth: 0, p: 0.5, borderRadius: 1, '&[aria-pressed="true"]': { bgcolor: 'action.selected' } }}>
            <Box aria-hidden="true" sx={{ width: '100%', maxWidth: 34, height: 96, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end' }}>
              {[[other, amber], [fail, red], [pass, passedColor]].map(([count, color]) => (
                <Box key={color} sx={{ height: `${total ? 100 * count / total : 0}%`, bgcolor: color }} />
              ))}
            </Box>
          </Button>
        ))}
      </Box>
      <Stack direction="row" justifyContent="space-between" gap={1} sx={{ mt: 0.5 }}>
        <Typography variant="body2" color="text.secondary">{recentRuns[0].date}</Typography>
        <Typography variant="body2" color="text.secondary">{recentRuns[recentRuns.length - 1].date}</Typography>
      </Stack>
    </Paper>
  );
}

function recentRunOutcomes(sessions) {
  return sessions.slice(0, 16).reverse().map(({ id, startedAt, tests }) => {
    const counts = resultCounts(tests);
    const pass = counts.get('pass') || 0;
    const fail = counts.get('fail') || 0;
    return { id, date: formatRunDate(startedAt), pass, fail, other: tests.length - pass - fail, total: tests.length };
  });
}

export function PartitionHealth({ tests }) {
  const partitions = new Map();
  for (const test of tests) {
    const partition = test.partition || 'Unspecified';
    if (!partitions.has(partition)) partitions.set(partition, { total: 0, failed: 0, aborted: 0 });
    const row = partitions.get(partition);
    row.total += 1;
    row.failed += Number(test.result === 'fail');
    row.aborted += Number(test.result === 'abort');
  }
  const rows = [...partitions].sort(([a, first], [b, second]) =>
    second.failed - first.failed || second.aborted - first.aborted || a.localeCompare(b));
  if (!rows.length) return null;
  return (
    <Paper component="section" variant="outlined" sx={{ p: 2 }}>
      <Typography component="h2" variant="h6">Partition test outcomes</Typography>
      <Table size="small" aria-label="Partition test outcomes in the selected run">
        <TableHead><TableRow>
          <TableCell sx={{ pl: 0 }}>Partition</TableCell>
          <TableCell align="right">Test cases</TableCell>
          <TableCell align="right">Failed</TableCell>
          <TableCell align="right">Aborted</TableCell>
        </TableRow></TableHead>
        <TableBody>
          {rows.map(([partition, { total, failed, aborted }]) => (
            <TableRow key={partition}>
              <TableCell component="th" scope="row" sx={{ pl: 0, overflowWrap: 'anywhere' }}>{partition}</TableCell>
              <TableCell align="right">{total}</TableCell>
              <TableCell align="right" sx={{ color: failed ? red : 'text.secondary' }}>{failed}</TableCell>
              <TableCell align="right">{aborted}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Paper>
  );
}
