"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { deleteMyAccount } from "@/lib/actions/account";
import { ConfirmButton } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";

/**
 * Strings resolved on the server by whichever account page renders this (the
 * team page from dict("en"), the portal from its cookie's locale) — a client
 * component can't read the dictionary itself. Same shape as account-forms.tsx.
 */
export type DeleteAccountLabels = {
  intro: string;
  details: string;
  password: string;
  button: string;
  confirm: string;
};

/**
 * Self-service account deletion (App Store / Google Play requirement).
 *
 * The password re-check and the two-step ConfirmButton are the two brakes. On
 * success the action redirects to /login?deleted=1, so the only result this
 * component ever renders is a refusal.
 */
export function DeleteAccountForm({ labels }: { labels: DeleteAccountLabels }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div className="space-y-4 p-4">
      <p className="text-[calc(13px*var(--text-scale,1))] text-muted">
        {labels.intro}{" "}
        <Link
          href="/delete-account"
          className="text-ink underline underline-offset-4 hover:text-primary-dim"
        >
          {labels.details}
        </Link>
      </p>
      <Field label={labels.password} htmlFor="delete_password">
        <Input
          id="delete_password"
          name="delete_password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => {
            setPassword(e.currentTarget.value);
            setError(null);
          }}
        />
      </Field>
      <div className="flex flex-wrap items-center gap-3">
        <ConfirmButton
          confirmLabel={labels.confirm}
          disabled={pending || !password}
          aria-busy={pending}
          onConfirm={() => {
            setError(null);
            startTransition(async () => {
              const result = await deleteMyAccount(password);
              if (result && !result.ok) setError(result.message);
            });
          }}
        >
          {pending && <Loader2 className="size-3.5 animate-spin" aria-hidden />}
          {labels.button}
        </ConfirmButton>
        {error && (
          <p role="status" className="text-[calc(13px*var(--text-scale,1))] text-danger">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
