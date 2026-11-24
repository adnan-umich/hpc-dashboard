import React, { useEffect, useState } from 'react';
import { Box, Slider, Typography } from '@mui/material';

const dayLabel = new Intl.DateTimeFormat('en-US', { day: 'numeric', timeZone: 'UTC' });
const dateLabel = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

export const formatActivityDate = (date) => dateLabel.format(new Date(`${date}T00:00:00Z`));

export function activityDates() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Detroit', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
  const date = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  const end = Date.UTC(Number(date.year), Number(date.month) - 1, Number(date.day));
  return Array.from({ length: 14 }, (_, index) =>
    new Date(end - (13 - index) * 86_400_000).toISOString().slice(0, 10));
}

export default function ReFrameActivityFilter({ dates, range, onChange, refreshCount }) {
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);
  const selection = preview || range;
  const dayWidth = 100 / dates.length;
  const activity = result?.activity || [];
  const byDate = new Map(activity.map((day) => [day.date, day]));
  const maxLoads = Math.max(1, ...activity.map(({ loads }) => loads));
  const limited = activity.some((day) => day.limited);
  const points = dates.map((date) => {
    const day = byDate.get(date);
    return day ? 88 - (76 * day.loads) / maxLoads : null;
  });
  const activityPath = points.map((point, index) => {
    if (point === null) return '';
    const command = index === 0 || points[index - 1] === null ? 'M' : 'L';
    return `${command} ${(index + 0.5) * dayWidth} ${point}`;
  }).join(' ');

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/reframe/module-activity/', {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    }).then((response) => {
      if (!response.ok) throw new Error('Daily activity unavailable');
      return response.json();
    }).then((data) => {
      if (!controller.signal.aborted) setResult(data);
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ error: true });
    });
    return () => controller.abort();
  }, [refreshCount]);

  return (
    <Box component="section" aria-label="Software usage date filter"
      sx={{
        flex: { xs: '1 1 100%', md: '1 1 0' }, order: { xs: 1, md: 0 },
        minWidth: 0, color: '#fff',
        bgcolor: 'rgba(255,255,255,0.045)', borderRadius: '12px',
        px: { xs: 1, sm: 1.5 }, pt: 0.75, pb: 0.25,
      }}>
      <Box>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 0.5, flexWrap: 'wrap', mb: 0.5 }}>
          <Typography variant="caption" component="div" sx={{ color: '#d0ddeb' }}>
            Module loads per day
            {limited && ` · Up to ${result.perDayLimit.toLocaleString()} records/day`}
            {!result && ' · Loading activity'}
            {result?.error && ' · Activity unavailable'}
          </Typography>
          <Typography variant="caption" sx={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
            {formatActivityDate(dates[selection[0]])}–{formatActivityDate(dates[selection[1]])}
          </Typography>
        </Box>
        <Box sx={{ position: 'relative', display: 'grid', gridTemplateColumns: `repeat(${dates.length}, minmax(0, 1fr))` }}>
          <Box aria-hidden="true" sx={{
            position: 'absolute', insetBlock: 0, pointerEvents: 'none', borderRadius: '7px',
            left: `${selection[0] * dayWidth}%`,
            width: `${(selection[1] - selection[0] + 1) * dayWidth}%`,
            bgcolor: 'rgba(137,201,255,0.14)',
            '@media (prefers-reduced-motion: no-preference)': { transition: 'left 90ms ease-out, width 90ms ease-out' },
          }} />
          <Box component="svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"
            sx={{ position: 'absolute', left: 0, bottom: '3px', width: '100%', height: 20, pointerEvents: 'none' }}>
            <path d={activityPath} fill="none" stroke="#8cb7dc" strokeWidth="1.5"
              strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          </Box>
          {dates.map((date, index) => {
            const entry = byDate.get(date);
            const active = index >= selection[0] && index <= selection[1];
            const caption = entry
              ? `${formatActivityDate(date)}: ${entry.loads.toLocaleString()} module load requests${entry.limited ? ' in sampled records' : ''}`
              : `${formatActivityDate(date)}: activity unavailable`;
            return (
              <Box key={date} title={caption} aria-label={caption} role="img" sx={{
                position: 'relative', textAlign: 'center', py: '3px',
                color: active ? '#fff' : '#b7c9dc',
              }}>
                <Typography component="span" variant="body2"
                  sx={{ display: 'block', fontSize: 12, fontVariantNumeric: 'tabular-nums', fontWeight: active ? 700 : 400 }}>
                  {dayLabel.format(new Date(`${date}T00:00:00Z`))}
                </Typography>
                <Box sx={{ height: 20, position: 'relative' }}>
                  {entry && <Box sx={{
                    position: 'absolute', top: `${points[index]}%`, left: '50%',
                    transform: 'translate(-50%, -50%)', width: 5, height: 5,
                    bgcolor: active ? '#c8e8ff' : '#8cb7dc', borderRadius: '50%',
                  }} />}
                </Box>
              </Box>
            );
          })}
        </Box>
        <Box sx={{ mx: `${dayWidth / 2}%`, height: 25 }}>
          <Slider
            size="small" min={0} max={dates.length - 1} value={selection} disableSwap
            getAriaLabel={(index) => index === 0 ? 'Software usage start date' : 'Software usage end date'}
            getAriaValueText={(index) => formatActivityDate(dates[index])}
            valueLabelFormat={(index) => formatActivityDate(dates[index])} valueLabelDisplay="auto"
            onChange={(_, value) => setPreview(value)}
            onChangeCommitted={(_, value) => { onChange(value); setPreview(null); }}
            sx={{
              color: '#a7d9ff', height: 3, py: '11px',
              '& .MuiSlider-rail': { bgcolor: '#5c7f9f', opacity: 1 },
              '& .MuiSlider-track': { border: 0 },
              '& .MuiSlider-thumb': {
                width: 10, height: 10, bgcolor: '#e8f5ff',
                '&:hover, &.Mui-focusVisible': { boxShadow: '0 0 0 5px rgba(131,206,255,0.28)' },
              },
              '& .MuiSlider-valueLabel': { bgcolor: '#194267', color: '#fff', borderRadius: '6px' },
            }}
          />
        </Box>
      </Box>
    </Box>
  );
}
