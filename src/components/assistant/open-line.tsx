"use client";

import { useEffect } from "react";
import { assistantSocket } from "@/lib/assistant/socket";

/** Keeps the socket to the Mac open while any assistant screen is (lib/assistant/socket.ts). Draws nothing. */
export function AssistantOpenLine() {
  useEffect(() => {
    const visible = () => assistantSocket.setVisible(document.visibilityState === "visible");
    const online = () => assistantSocket.setVisible(true);
    assistantSocket.start();
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("online", online);
    return () => {
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener("online", online);
      assistantSocket.stop();
    };
  }, []);
  return null;
}
