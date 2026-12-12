"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { INTRO_COOKIE } from "@/lib/intro-pref";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { EmailInput } from "@/components/ui/typed-inputs";
import { isTouchDevice } from "@/lib/use-touch";

/**
 * /login is the one route teammates and clients share, so this form has to be
 * able to speak either language — but it stays a plain English component and
 * takes the words as a prop. The locale decision lives entirely in the page,
 * which is a server component and can read the cookie; a `"use client"` file
 * can't take the Dict. Defaulting to today's English means a caller that
 * passes nothing renders exactly what it always did.
 */
export type LoginFormLabels = {
  email: string;
  emailPlaceholder: string;
  password: string;
  submit: string;
  wrongCredentials: string;
};

const LOGIN_LABELS_EN: LoginFormLabels = {
  email: "Email",
  emailPlaceholder: "you@kagusoftware.com",
  password: "Password",
  submit: "Sign in",
  wrongCredentials: "Wrong email or password.",
};

export function LoginForm({ labels = LOGIN_LABELS_EN }: { labels?: LoginFormLabels }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The cursor starts in the email field on a computer. Not on a phone, where
  // focusing raises the keyboard over the page before anyone has looked at it.
  // An effect rather than `autoFocus`: the server can't know which device this
  // is, and React would focus during hydration before the answer was known.
  useEffect(() => {
    if (!isTouchDevice()) document.getElementById("email")?.focus();
  }, []);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);

    const form = new FormData(event.currentTarget);
    const supabase = createClient();
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: String(form.get("email")),
      password: String(form.get("password")),
    });

    if (signInError) {
      setError(labels.wrongCredentials);
      setPending(false);
      return;
    }

    // Every login plays the daily intro, not just the day's first open —
    // signOut clears this too, but a session can also just expire.
    document.cookie = `${INTRO_COOKIE}=; path=/; max-age=0`;
    router.push("/");
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <Field label={labels.email} htmlFor="email">
        <EmailInput
          id="email"
          name="email"
          required
          // "username" pairs this with the password below for password
          // managers and iOS's saved-password bar.
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          enterKeyHint="next"
          // On a phone Return moves on to the password, as the key says. If the
          // password is already filled in (autofill), Return signs in as usual.
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.nativeEvent.isComposing || !isTouchDevice()) return;
            const password = document.getElementById("password");
            if (!(password instanceof HTMLInputElement) || password.value) return;
            e.preventDefault();
            password.focus();
          }}
          placeholder={labels.emailPlaceholder}
        />
      </Field>
      <Field label={labels.password} htmlFor="password" error={error}>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          enterKeyHint="go"
          required
        />
      </Field>
      <Button
        type="submit"
        variant="primary"
        // 50px on touch, the height of a sheet's or a form's main iOS button.
        className="w-full touch:h-[50px] touch:text-base"
        disabled={pending}
        aria-busy={pending}
      >
        {pending && <Loader2 className="size-3.5 animate-spin touch:size-4" aria-hidden />}
        {labels.submit}
      </Button>
    </form>
  );
}
