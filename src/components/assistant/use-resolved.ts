"use client";

import { useEffect, useState } from "react";

/**
 * The value of a promise the server started but didn't wait for, so the screen opens at once and this fills in.
 * `null` until then. When a refresh brings a new promise, the old value stays until the new one is in.
 */
export function useResolved<T>(promise: Promise<T>): { value: T } | null {
  const [resolved, setResolved] = useState<{ value: T } | null>(null);
  useEffect(() => {
    let current = true;
    promise.then(
      (value) => current && setResolved({ value }),
      () => {},
    );
    return () => {
      current = false;
    };
  }, [promise]);
  return resolved;
}
