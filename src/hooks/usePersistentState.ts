import { useEffect, useState } from 'react';

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null; // Storage can be disabled (private browsing, strict privacy settings).
  }
}

/** A string state value that is saved to localStorage and restored on the next visit. */
export function usePersistentState(key: string, fallback: string) {
  const [value, setValue] = useState(() => read(key) ?? fallback);

  useEffect(() => {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Not being able to save shouldn't break editing.
    }
  }, [key, value]);

  return [value, setValue] as const;
}
