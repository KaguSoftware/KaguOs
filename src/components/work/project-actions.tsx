"use client";

import { deleteProject } from "@/lib/actions/work/projects";
import { ConfirmButton } from "@/components/ui/button";
import { useAction } from "@/lib/use-action";

/**
 * What goes with a project (every table hangs off it `on delete cascade`).
 * Shared with the project page's phone ⋯ menu.
 */
export const PROJECT_DELETE_MESSAGE =
  "Its ideas, credentials, client portal and intake answers go with it. This can't be undone.";

export function ProjectActions({
  projectId,
  projectName,
}: {
  projectId: string;
  projectName: string;
}) {
  const { pending, run } = useAction();

  return (
    <div className="flex items-center gap-3">
      <ConfirmButton
        size="sm"
        disabled={pending}
        confirmLabel="Really delete?"
        sheetTitle={`Delete “${projectName}”?`}
        sheetMessage={PROJECT_DELETE_MESSAGE}
        onConfirm={() =>
          run(() => deleteProject(projectId), { success: "Project deleted." })
        }
      >
        Delete project
      </ConfirmButton>
    </div>
  );
}
