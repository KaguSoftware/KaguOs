"use client";

import type { ComponentProps } from "react";
import AppError from "./(app)/error";

/**
 * Catches what the group boundaries can't: an error thrown by the (app) or
 * (client) layout itself, such as the session read failing. No shell is around
 * it here, so it brings its own side padding.
 */
export default function RootError(props: ComponentProps<typeof AppError>) {
  return (
    <main className="px-4 py-6">
      <AppError {...props} />
    </main>
  );
}
