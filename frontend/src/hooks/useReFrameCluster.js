import { useCallback, useEffect, useRef, useState } from 'react';

export const reframeClusters = {
  greatlakes: 'Great Lakes',
  lighthouse: 'Lighthouse',
  armis2: 'Armis2',
};

async function readClusterEndpoint(path, signal) {
  const response = await fetch(path, { signal, cache: 'no-store', headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error('Cluster endpoint unavailable');
  return response.json();
}

const feeds = {
  health: {
    path: 'get_health',
    normalize: (data) => numericEntries(data),
  },
  availability: {
    path: 'get_partition_stats',
    normalize: (data) => ({
      idle: numericEntries(data?.idle),
      mixed: numericEntries(data?.mixed),
    }),
  },
};

function numericEntries(data) {
  return Object.fromEntries(Object.entries(data || {}).filter(([, value]) =>
    typeof value === 'number' && Number.isFinite(value)));
}

export default function useReFrameCluster(cluster) {
  const [snapshots, setSnapshots] = useState({});
  const request = useRef(null);

  const refresh = useCallback(() => {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 12000);

    const requests = Object.entries(feeds).map(async ([name, { path, normalize }]) => {
      let snapshot;
      try {
        const data = await readClusterEndpoint(`/${path}/${cluster}/`, controller.signal);
        snapshot = { data: normalize(data), updatedAt: new Date() };
      } catch {
        snapshot = { error: true };
      }
      if (request.current !== controller) return;
      setSnapshots((previous) => ({
        ...previous,
        [cluster]: {
          ...previous[cluster],
          [name]: { ...previous[cluster]?.[name], ...snapshot, error: Boolean(snapshot.error) },
        },
      }));
    });

    Promise.all(requests).finally(() => {
      window.clearTimeout(timeout);
      if (request.current === controller) request.current = null;
    });
  }, [cluster]);

  useEffect(() => {
    refresh();
    const timer = window.setInterval(refresh, 60000);
    return () => {
      window.clearInterval(timer);
      const controller = request.current;
      request.current = null;
      controller?.abort();
    };
  }, [refresh]);

  return { ...snapshots[cluster], refresh };
}
