"use client";

import { useEffect } from "react";
import { markAgreedSeen } from "@/lib/actions/agreed";

/** Stamps "last looked" once the page has really been on screen for a moment:
    not on prefetch, and not for a tab opened in the background. */
export function MarkSeen() {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const start = () => {
      clearTimeout(timer);
      if (document.visibilityState === "visible") timer = setTimeout(() => void markAgreedSeen(), 2000);
    };
    start();
    document.addEventListener("visibilitychange", start);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", start);
    };
  }, []);
  return null;
}
