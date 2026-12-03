'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from './api';

/**
 * Loads a GET endpoint. Keeps previous data visible while refreshing so the UI
 * does not flash empty / jump when the path or reload changes.
 */
export function useFetch<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(path !== null);

  const load = useCallback(async () => {
    if (path === null) return;
    setLoading(true);
    try {
      const next = await api<T>(path);
      setData(next);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    load();
  }, [load]);

  return { data, error, loading, reload: load, setData };
}
