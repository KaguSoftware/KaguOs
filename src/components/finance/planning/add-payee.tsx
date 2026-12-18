"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CreateForm, CreateOverlay } from "@/components/ui/create";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { addPayeeAction } from "@/lib/fin/actions/shares";

/** Add someone who is paid a share of projects but holds no company-wide share. */
export function AddPayeeButton() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" size="sm" onClick={() => setOpen(true)}>
        <UserPlus className="size-3.5" aria-hidden />
        Add person
      </Button>
      {open && (
        <CreateOverlay
          title="Add a person"
          hint="Someone paid a percentage of projects. They get no share of the company's overall profit, and no access to Finance."
          open
          onClose={() => setOpen(false)}
        >
          <CreateForm
            action={addPayeeAction}
            fieldLabels={{ name: "Name" }}
            submitLabel="Add person"
            onCancel={() => setOpen(false)}
            onDone={() => {
              setOpen(false);
              router.refresh();
            }}
          >
            <Field label="Name" htmlFor="payee-name">
              <Input id="payee-name" name="name" maxLength={120} placeholder="Full name" />
            </Field>
            <Field label="Note" htmlFor="payee-notes">
              <Input id="payee-notes" name="notes" maxLength={500} placeholder="e.g. Freelance designer" />
            </Field>
          </CreateForm>
        </CreateOverlay>
      )}
    </>
  );
}
