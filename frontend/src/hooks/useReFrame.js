import { useCallback, useEffect, useRef, useState } from 'react';

export default function useReFrame() {
  const request = useRef(null);
  const [sessions, setSessions] = useState([]);
  const [updatedAt, setUpdatedAt] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    try {
      const response = await fetch('/api/reframe/', {
        signal: controller.signal,
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) throw new Error('Unable to load ReFrame test results.');
      const data = await response.json();
      if (!Array.isArray(data.sessions)) throw new Error('Invalid results response.');
      if (controller.signal.aborted) return;
      setSessions(data.sessions);
      setUpdatedAt(new Date());
      setError('');
    } catch {
      if (!controller.signal.aborted) setError('Unable to load ReFrame test results.');
    } finally {
      if (request.current === controller) {
        request.current = null;
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    refresh();
    const timer = window.setInterval(refresh, 30_000);
    return () => {
      window.clearInterval(timer);
      request.current?.abort();
      request.current = null;
    };
  }, [refresh]);

  return { sessions, updatedAt, loading, error, refresh };
}
