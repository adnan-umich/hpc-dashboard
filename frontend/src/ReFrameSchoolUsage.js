import React, { useEffect, useState } from 'react';
import { Alert, Box, Button, LinearProgress, Paper, Typography } from '@mui/material';
import {
  CartesianGrid, Cell, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis,
} from 'recharts';

const areaColors = [
  '#00274C', '#A66100', '#007A70', '#9A3324', '#7655A5', '#337AB7',
  '#567A27', '#AF4385', '#AB5729', '#4555A1', '#477B9D', '#815A38',
  '#007F9E', '#7D2347', '#615A91', '#39724C', '#795830', '#566275',
];

function AreaSwatch({ color }) {
  return <Box component="span" aria-hidden="true" sx={{
    display: 'inline-block', width: 10, height: 10, borderRadius: '50%',
    bgcolor: color, flexShrink: 0,
  }} />;
}

export default function ReFrameSchoolUsage({ period, sampleEnd, usageError }) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);
  const current = result?.period === period && result.sampleEnd === sampleEnd && result.attempt === attempt ? result : null;
  const data = current?.data;
  const colorsByArea = new Map((data?.schools || [])
    .map(({ name }) => name)
    .sort((a, b) => a.localeCompare(b))
    .map((name, index) => [name, areaColors[index] || `hsl(${index * 137.5 % 360} 55% 37%)`]));
  const schools = data?.schools.map((school) => ({ ...school, color: colorsByArea.get(school.name) })) || [];

  useEffect(() => {
    if (!sampleEnd) return undefined;
    const controller = new AbortController();
    fetch(`/api/reframe/school-usage/?${period}`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    }).then(async (reply) => {
      const payload = await reply.json();
      if (!reply.ok) throw new Error(payload.error || 'School usage is unavailable.');
      if (!controller.signal.aborted) setResult({ period, sampleEnd, attempt, data: payload });
    }).catch((error) => {
      if (!controller.signal.aborted) setResult({ period, sampleEnd, attempt, error: error.message });
    });
    return () => controller.abort();
  }, [period, sampleEnd, attempt]);

  return (
    <Paper component="section" variant="outlined" sx={{ p: 2, minWidth: 0 }}>
      <Typography component="h2" variant="h6">Software Usage by School</Typography>
      <Typography variant="body2" color="text.secondary">
        One bubble per U-M executive area. Bubble size reflects the number of sampled users.
      </Typography>
      {!current && !usageError && <LinearProgress aria-label="Loading software usage by school" sx={{ mt: 2 }} />}
      {usageError && <Typography color="text.secondary" sx={{ mt: 1 }}>Waiting for Slurm software usage.</Typography>}
      {current?.error && (
        <Alert severity="warning" sx={{ mt: 2 }} action={
          <Button color="inherit" size="small" onClick={() => setAttempt((value) => value + 1)}>Retry</Button>
        }>
          {current.error}
        </Alert>
      )}
      {data && (
        <>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
            {data.matchedUsers.toLocaleString()} of {data.sampledUsers.toLocaleString()} sampled users matched
            {data.failedLookups > 0 && ` · ${data.failedLookups.toLocaleString()} lookups unavailable`}
            {data.limited && ' · Most recent 5,000 matching records'}
          </Typography>
          {schools.length ? (
            <>
              <Box role="group" aria-label="Bubble plot of scanned jobs and average distinct module requests by executive area"
                sx={{ height: 330, mt: 1 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <ScatterChart margin={{ top: 16, right: 28, bottom: 26, left: 18 }}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis type="number" dataKey="averageModules" domain={[0, 'auto']} tick={{ fontSize: 12 }}
                      label={{ value: 'Mean distinct modules per user', position: 'insideBottom', offset: -12 }} />
                    <YAxis type="number" dataKey="jobs" domain={[0, 'auto']} allowDecimals={false} tick={{ fontSize: 12 }}
                      label={{ value: 'Scanned jobs', angle: -90, position: 'insideLeft' }} />
                    <ZAxis type="number" dataKey="users" domain={[0, 'dataMax']} range={[45, 1100]} />
                    <Tooltip cursor={{ strokeDasharray: '3 3' }} content={({ active, payload }) => {
                      const school = payload?.[0]?.payload;
                      return active && school ? (
                        <Paper variant="outlined" sx={{ p: 1.5 }}>
                          <Typography fontWeight={600} sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                            <AreaSwatch color={school.color} />{school.name}
                          </Typography>
                          <Typography variant="body2">
                            {school.users.toLocaleString()} users · {school.jobs.toLocaleString()} jobs · {school.averageModules} mean distinct modules
                          </Typography>
                        </Paper>
                      ) : null;
                    }} />
                    <Scatter data={schools} isAnimationActive={false}>
                      {schools.map(({ name, color }) => (
                        <Cell key={name} fill={color} stroke={color} fillOpacity={0.65} />
                      ))}
                    </Scatter>
                  </ScatterChart>
                </ResponsiveContainer>
              </Box>
              <Box component="ul" aria-label="Executive area legend" sx={{
                listStyle: 'none', display: 'grid', gridTemplateColumns: { sm: 'repeat(2, minmax(0, 1fr))' },
                gap: 1, m: 0, p: 0, mt: 1,
              }}>
                {schools.map((school) => (
                  <Box component="li" key={school.name} sx={{ display: 'flex', alignItems: 'baseline', gap: 1 }}>
                    <AreaSwatch color={school.color} />
                    <Typography variant="body2" component="span">
                      {school.name}
                      <Box component="span" sx={{ display: 'block', color: 'text.secondary' }}>
                        {school.users.toLocaleString()} users · {school.jobs.toLocaleString()} jobs · {school.averageModules} mean distinct modules
                      </Box>
                    </Typography>
                  </Box>
                ))}
              </Box>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                Users with multiple executive areas are included once in each area.
              </Typography>
            </>
          ) : <Typography sx={{ mt: 1 }}>No executive areas were found for this window.</Typography>}
        </>
      )}
    </Paper>
  );
}
