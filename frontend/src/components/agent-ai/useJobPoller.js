import { useEffect, useRef, useState } from 'react';
import { aiRequest } from './api';

const TERMINAL = new Set(['succeeded', 'failed']);

/**
 * Polls a job URL (returns { job }) until it succeeds, fails, or pauses for needs_input.
 * Starts at 800ms, then 2s backing off to 5s.
 */
export function useJobPoller(url, { onDone, pollKey = 0 } = {}) {
  const [job, setJob] = useState(null);
  const [error, setError] = useState(null);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => {
    if (!url) return undefined;
    let cancelled = false;
    let timer = null;
    let delay = 2000;
    let failures = 0;

    const tick = async () => {
      try {
        const data = await aiRequest(url);
        if (cancelled) return;
        failures = 0;
        setJob(data.job);
        if (data.job && TERMINAL.has(data.job.status)) {
          doneRef.current?.(data.job);
          return;
        }
        if (data.job && data.job.status === 'needs_input') {
          return;
        }
      } catch (err) {
        if (cancelled) return;
        failures += 1;
        if (failures >= 5 || err.status === 404) {
          setError(err);
          return;
        }
      }
      delay = Math.min(5000, delay + 500);
      timer = setTimeout(tick, delay);
    };
    timer = setTimeout(tick, 800);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [url, pollKey]);

  return { job, error };
}
