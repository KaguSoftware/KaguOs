// Rehearse migrations and a safety test on the hosted database, saving nothing.
//   node scripts/rehearse-migrations.mjs 0100_agreed.sql [more.sql…] --test agreed/agreed.safety.sql
// Everything runs in ONE transaction whose last statement always fails, so it
// can only ever roll back. Locks are short: it gives up rather than wait for one.
import fs from "node:fs";

const REF = "ibbfptujwtbfwdefllgz";
const PASSED = "REHEARSAL PASSED, NOTHING SAVED";
const args = process.argv.slice(2);
const at = args.indexOf("--test");
const files = (at < 0 ? args : args.slice(0, at)).map((f) => `supabase/migrations/${f}`);
if (at >= 0) files.push(`supabase/tests/${args[at + 1]}`);
if (files.length === 0) {
  console.error("usage: node scripts/rehearse-migrations.mjs <migration.sql>… [--test <test.sql>]");
  process.exit(1);
}

/** The file without its own transaction. Refuses one that could still end ours. */
function body(file) {
  const sql = fs.readFileSync(file, "utf8").replace(/^(begin|commit|rollback)\s*;[ \t]*\r?$/gim, "");
  const code = sql.replace(/--.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/'(?:[^']|'')*'/g, "''");
  if (/\b(commit|rollback|start\s+transaction|prepare\s+transaction)\b(?!\s+(preserve|delete|drop)\b)/i.test(code) || /\bend\s+(transaction|work)\b/i.test(code)) {
    throw new Error(`${file} still controls a transaction; not sending it.`);
  }
  return sql;
}

const query = [
  "begin;",
  "set local lock_timeout = '4s'; set local statement_timeout = '45s';",
  ...files.map(body),
  `reset role; do $rehearsal$ begin raise exception '${PASSED}'; end $rehearsal$;`,
].join("\n");

const token = fs
  .readFileSync(".env.local", "utf8")
  .split(/\r?\n/)
  .find((l) => l.startsWith("SUPABASE_ACCESS_TOKEN="))
  ?.slice("SUPABASE_ACCESS_TOKEN=".length)
  .trim();
if (!token) throw new Error("SUPABASE_ACCESS_TOKEN not found in .env.local");

const res = await fetch(`https://api.supabase.com/v1/projects/${REF}/database/query`, {
  method: "POST",
  headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  body: JSON.stringify({ query }),
});
const text = await res.text();
if (!res.ok && text.includes(PASSED)) {
  console.log(PASSED, files.join(", "));
} else {
  console.error("FAILED", res.status, text);
  process.exit(1);
}
