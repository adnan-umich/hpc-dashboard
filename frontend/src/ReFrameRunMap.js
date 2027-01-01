import React, { useEffect, useMemo, useRef, useState } from 'react';

const outcomeColors = { pass: '#ddd5c0', fail: '#ff704e', abort: '#ffb654' };
const tau = 2 * Math.PI;
const funnelDepth = 240;
const rotationPeriod = 90000;
const reducedMotion = '(prefers-reduced-motion: reduce)';

function project(angle, radius, depth = 0) {
  return [500 + Math.cos(angle) * radius * 445, 257 + Math.sin(angle) * radius * 192 + depth];
}

export default function ReFrameRunMap({ tests, selection, onSelect }) {
  const canvas = useRef(null);
  const rotation = useRef(0);
  const [rotating, setRotating] = useState(() => !window.matchMedia(reducedMotion).matches);

  useEffect(() => {
    const preference = window.matchMedia(reducedMotion);
    const updateMotion = (event) => setRotating(!event.matches);
    preference.addEventListener('change', updateMotion);
    return () => preference.removeEventListener('change', updateMotion);
  }, []);
  const partitions = useMemo(() => {
    const groups = new Map();
    for (const test of tests) {
      const name = test.partition || 'Unspecified';
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push(test);
    }
    return [...groups].sort(([a], [b]) => a.localeCompare(b));
  }, [tests]);

  useEffect(() => {
    const element = canvas.current;
    const context = element.getContext('2d');
    if (!context) return undefined;

    function draw() {
      if (!element.width || !element.height) return;
      context.resetTransform();
      context.clearRect(0, 0, element.width, element.height);
      const scale = Math.min(element.width / 1000, element.height / 585);
      context.setTransform(scale, 0, 0, scale, (element.width - 1000 * scale) / 2, (element.height - 585 * scale) / 2);

      function trace(points, color) {
        context.beginPath();
        points.forEach(([x, y], index) => index ? context.lineTo(x, y) : context.moveTo(x, y));
        context.strokeStyle = color;
        context.stroke();
      }

      for (let index = 0; index <= 22; index += 1) {
        const t = index / 22;
        const radius = 1 - 0.85 * t;
        const depth = funnelDepth * t ** 2.4;
        trace(Array.from({ length: 97 }, (_, i) => project(i * tau / 96, radius, depth)),
          index % 5 === 0 ? '#5e533d' : '#282823');
      }
      for (let index = 0; index < 80; index += 1) {
        trace(Array.from({ length: 23 }, (_, i) => {
          const t = i / 22;
          return project(index * tau / 80 + rotation.current, 1 - 0.85 * t, funnelDepth * t ** 2.4);
        }), index % 5 === 0 ? '#534734' : '#262621');
      }

      partitions.forEach(([name, cases], groupIndex) => {
        const sector = tau / partitions.length;
        const start = groupIndex * sector - Math.PI + rotation.current;
        const active = selection === 'all' || selection === name;
        context.globalAlpha = active ? 1 : 0.18;

        cases.forEach(({ result }, index) => {
          const fraction = ((index + 1) * 0.61803398875) % 1;
          const angle = start + sector * (0.06 + fraction * 0.88);
          const jitter = ((index + 1) * 0.41421356237) % 1;
          const pass = result === 'pass';
          const radius = pass ? 0.96 + jitter * 0.1 : 0.26 + jitter * 0.63;
          const [x, y] = project(angle, radius, pass ? 0 : funnelDepth * ((1 - radius) / 0.85) ** 2.4);
          const color = outcomeColors[result] || '#899088';
          const pin = pass ? 0 : 12 + jitter * 40;
          if (pin) trace([[x, y], [x, y - pin]], color);
          context.fillStyle = color;
          context.beginPath();
          context.arc(x, y - pin, pass ? 1.5 : 2.5, 0, tau);
          context.fill();
        });

        if (partitions.length <= 12) {
          const angle = start + sector / 2;
          const [x, y] = project(angle, 1.07);
          context.fillStyle = '#f0b568';
          context.textAlign = 'center';
          context.font = 'bold 13px monospace';
          context.fillText(name.toUpperCase(), Math.max(70, Math.min(930, x)), y, 140);
          context.fillStyle = '#b5ada0';
          context.font = '11px monospace';
          context.fillText(`${cases.length} TESTS`, Math.max(70, Math.min(930, x)), y + 15);
        }
      });

      context.globalAlpha = 1;
      context.fillStyle = '#0e0d0a';
      context.fillRect(434, 484, 132, 46);
      context.strokeStyle = '#77552d';
      context.strokeRect(434, 484, 132, 46);
      context.textAlign = 'center';
      context.font = 'bold 16px monospace';
      context.fillStyle = '#ffc079';
      context.fillText(tests.length.toLocaleString(), 500, 505);
      context.font = '10px monospace';
      context.fillStyle = '#c3baa9';
      context.fillText('TEST CASES', 500, 521);
    }

    function resize() {
      const { width, height } = element.getBoundingClientRect();
      const pixelRatio = window.devicePixelRatio || 1;
      element.width = Math.round(width * pixelRatio);
      element.height = Math.round(height * pixelRatio);
      draw();
    }

    let frame;
    let lastFrame;
    function animate(now) {
      const elapsed = lastFrame === undefined ? 0 : Math.min(now - lastFrame, 100);
      lastFrame = now;
      rotation.current = (rotation.current + elapsed * tau / rotationPeriod) % tau;
      draw();
      frame = window.requestAnimationFrame(animate);
    }

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    if (rotating) frame = window.requestAnimationFrame(animate);
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [partitions, rotating, selection, tests.length]);

  return (
    <section className="rf-panel rf-map">
      <header className="rf-panel-header">
        <h2>ReFrame run map</h2>
        <span>Sector = partition · Dot = test</span>
      </header>
      <div className="rf-map-body">
        <canvas ref={canvas} role="img" aria-label={`ReFrame outcome map with ${tests.length} tests across ${partitions.length} partitions`} />
      </div>
      <footer className="rf-map-footer">
        <div className="rf-legend">
          <span style={{ color: outcomeColors.pass }}>● Passed</span>
          <span style={{ color: outcomeColors.fail }}>● Failed</span>
          <span style={{ color: outcomeColors.abort }}>● Aborted</span>
          <span style={{ color: '#899088' }}>● Other</span>
        </div>
        <div className="rf-actions">
          <button type="button" onClick={() => setRotating((value) => !value)}>
            {rotating ? 'Pause rotation' : 'Start rotation'}
          </button>
          <label>Partition <select value={selection} onChange={(event) => onSelect(event.target.value)}>
            <option value="all">All partitions</option>
            {partitions.map(([name]) => <option key={name}>{name}</option>)}
          </select></label>
        </div>
      </footer>
    </section>
  );
}
