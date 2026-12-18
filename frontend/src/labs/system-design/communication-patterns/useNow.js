import { useEffect, useState } from 'react';

// Re-renders every `intervalMs` so countdowns and the timeline keep moving.
export function useNow(intervalMs = 250) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}
