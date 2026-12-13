"use client";

import { Plus } from "lucide-react";
import { NavAction } from "@/components/shell/page-header";

/** Window event the board listens for to open its top-level add box. */
export const ADD_CHECKS_EVENT = "kagu:testing-add-checks";

/**
 * "Add checks" as the phone nav bar's "+". The board owns the add box's state
 * and the page (a Server Component) owns the header, so this only announces
 * the tap. Phone only: desktop keeps its toolbar button, where it always was.
 */
export function AddChecksAction() {
  return (
    <span className="contents md:hidden">
      <NavAction
        label="Add checks"
        icon={<Plus />}
        onClick={() => window.dispatchEvent(new Event(ADD_CHECKS_EVENT))}
      />
    </span>
  );
}
