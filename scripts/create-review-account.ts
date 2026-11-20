/**
 * Creates or resets the App Store / Google Play review login (idempotent).
 *
 * Usage:  npm run review:account -- [email] [password]
 *         npx tsx scripts/create-review-account.ts [email] [password]
 *
 * Defaults to appreview@kagusoftware.com. With no password, a random one is
 * generated and printed. Running it again resets the password (to the one given,
 * or a fresh random one) and re-applies every setting below — so it is also the
 * way to bring the account back after a reviewer tests account deletion.
 *
 * The account is:
 *   - kind 'member', not an admin, showcase_mode = true (demo data only);
 *   - in NO sections. That is deliberate, not an omission: showcase mode already
 *     opens every section in the app (canAccess in lib/data/session.ts) and RLS
 *     lets demo rows through for anyone in showcase (private.in_showcase(),
 *     0016) — no membership is needed to see the demo. A membership would only
 *     add READ ACCESS TO REAL ROWS at the database (is_member(section) is the
 *     other arm of every select policy; chat has no demo rows at all), which a
 *     reviewer must never have, even by calling the API directly.
 *
 * ⚠️ Also add the email to REVIEW_ACCOUNT_EMAILS in the deployment's env. That
 * is what stops it ever leaving showcase mode (lib/actions/showcase.ts) and
 * pins ctx.showcase on regardless of the column (lib/data/session.ts).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { randomBytes } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const DEFAULT_EMAIL = "appreview@kagusoftware.com";
const FULL_NAME = "App Review";

function loadEnvLocal() {
  const envPath = resolve(process.cwd(), ".env.local");
  for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const match = line.match(/^([A-Za-z0-9_]+)=(.*)$/);
    if (match && !process.env[match[1]]) process.env[match[1]] = match[2];
  }
}

async function findUserId(
  supabase: SupabaseClient,
  email: string
): Promise<string | undefined> {
  for (let page = 1; ; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const hit = data.users.find((u) => u.email?.toLowerCase() === email);
    if (hit) return hit.id;
    if (data.users.length < 200) return undefined;
  }
}

async function main() {
  loadEnvLocal();

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local");
  }

  const email = (process.argv[2] ?? DEFAULT_EMAIL).trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+$/.test(email)) throw new Error(`Not an email: ${email}`);
  const password = process.argv[3] ?? randomBytes(12).toString("base64url");
  if (password.length < 8) throw new Error("Password must be at least 8 characters.");

  const supabase = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  let userId = await findUserId(supabase, email);
  if (userId) {
    const { error } = await supabase.auth.admin.updateUserById(userId, {
      password,
      email_confirm: true,
      user_metadata: { full_name: FULL_NAME },
    });
    if (error) throw error;
    console.log(`Reset ${email}`);
  } else {
    const { data, error } = await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: FULL_NAME },
    });
    if (error) throw error;
    userId = data.user.id;
    console.log(`Created ${email}`);
  }

  // The profile row is made by the auth trigger (0001); set every field we
  // depend on rather than trusting its defaults.
  const { error: profileError } = await supabase
    .from("profiles")
    .update({
      full_name: FULL_NAME,
      kind: "member",
      is_admin: false,
      showcase_mode: true,
    })
    .eq("id", userId);
  if (profileError) throw profileError;

  // No sections — see the header. Removing any is what makes a re-run a reset.
  const { error: membershipError } = await supabase
    .from("section_memberships")
    .delete()
    .eq("user_id", userId);
  if (membershipError) throw membershipError;

  // A member can't also be a client contact; clear anything left over.
  // (0062's client_users was dropped in 0072 — client_projects replaced it.)
  const { error: clientError } = await supabase
    .from("client_projects")
    .delete()
    .eq("user_id", userId);
  if (clientError) throw clientError;

  console.log("");
  console.log(`Email:    ${email}`);
  console.log(`Password: ${password}`);
  console.log("");
  console.log("member, not admin, showcase_mode = true, no section memberships.");
  const listed = (process.env.REVIEW_ACCOUNT_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase());
  if (!listed.includes(email)) {
    console.warn(
      `\n⚠️  ${email} is not in REVIEW_ACCOUNT_EMAILS in .env.local. Add it there AND in the deployment's environment, or the account can leave showcase mode with its password.`
    );
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
