"use client";

import { useState } from "react";
import { Plus, RefreshCcw } from "lucide-react";
import { NavAction } from "@/components/shell/page-header";
import { ActionSheet } from "@/components/ui/sheet";
import { usePendingPush } from "@/components/shell/route-progress";

const NEW_TRANSACTION = "/management/finance/new-transaction";
const NEW_RECURRING = "/management/finance/new-recurring";

/**
 * The Finance tab's two "New …" verbs. Desktop shows both buttons exactly as
 * before; a phone gets one 44px "+" that asks which (an ActionSheet), so the
 * pair never wraps onto a line of its own under the description.
 */
export function FinanceHeaderActions() {
  const push = usePendingPush();
  const [open, setOpen] = useState(false);
  return (
    <>
      <span className="hidden gap-2 md:flex">
        <NavAction
          href={NEW_RECURRING}
          label="New recurring"
          icon={<RefreshCcw />}
          variant="outline"
        />
        <NavAction href={NEW_TRANSACTION} label="New transaction" icon={<Plus />} />
      </span>
      <span className="contents md:hidden">
        <NavAction label="New" icon={<Plus />} onClick={() => setOpen(true)} />
      </span>
      <ActionSheet
        open={open}
        onClose={() => setOpen(false)}
        actions={[
          {
            label: "New transaction",
            icon: <Plus />,
            onSelect: () => push(NEW_TRANSACTION),
          },
          {
            label: "New recurring item",
            icon: <RefreshCcw />,
            onSelect: () => push(NEW_RECURRING),
          },
        ]}
      />
    </>
  );
}
