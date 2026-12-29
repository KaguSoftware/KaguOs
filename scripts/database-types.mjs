// Writes src/lib/database.types.ts from a running local database, or with
// --check fails when the committed file no longer matches it. Run it through
// `npm run db:types` or `npm run test:db`, which build that database.
//
// Supabase's generator types every text column as `string`. Most of ours are
// limited by a CHECK to a few words, so those are narrowed here, from the same
// constraints the database enforces.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const [workdir, container, mode] = process.argv.slice(2);
const root = new URL("..", import.meta.url);
const out = new URL("src/lib/database.types.ts", root);
const run = (file, args) =>
  execFileSync(file, args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });

let types = run(new URL("node_modules/.bin/supabase", root).pathname, [
  "--workdir", workdir, "gen", "types", "typescript", "--local", "--schema", "public",
]);

// One row per CHECK that lists the allowed values of a single column.
const checks = run("docker", [
  "exec", container, "psql", "-U", "postgres", "-d", "postgres", "-At", "-F", "\t", "-c",
  `select t.relname, a.attname, pg_get_constraintdef(c.oid)
     from pg_constraint c
     join pg_class t on t.oid = c.conrelid
     join pg_namespace n on n.oid = t.relnamespace
     join pg_attribute a on a.attrelid = t.oid and a.attnum = c.conkey[1]
    where n.nspname = 'public' and c.contype = 'c' and cardinality(c.conkey) = 1
    order by 1, 2, c.conname`,
]);

/** The literal values a constraint allows, or null when it says anything else. */
function allowed(definition) {
  const list = definition.match(
    /^CHECK \(+(?:"?\w+"? IS NULL\) OR \()?"?\w+"? (?:= ANY \(|<@ )ARRAY\[([^\]]+)\]\)+$/
  );
  if (!list) return null;
  return list[1].split(", ").map((item) => {
    const text = item.match(/^'([^']*)'::(\w+)$/);
    if (!text) return item; // a bare number
    return text[2] === "text" ? JSON.stringify(text[1]) : text[1];
  });
}

for (const line of checks.trim().split("\n")) {
  const [table, column, definition] = line.split("\t");
  const values = allowed(definition);
  if (!values) continue;
  const start = types.indexOf(`"${table}": {\n                  Row: {`);
  if (start === -1) throw new Error(`database-types: no table "${table}" in the generated file`);
  const end = types.indexOf("Relationships:", start);
  const union = values.join(" | ");
  const block = types
    .slice(start, end)
    .replace(
      new RegExp(`("${column}"\\??: )(string\\[\\]|string|number)(?![\\w[])`, "g"),
      (_, key, type) => key + (type.endsWith("[]") ? `(${union})[]` : union)
    );
  types = types.slice(0, start) + block + types.slice(end);
}

types = `// Generated from supabase/migrations. Don't edit: run \`npm run db:types\`.\n${types.trimEnd()}\n`;

if (mode === "--check") {
  if (readFileSync(out, "utf8") !== types) {
    console.error("src/lib/database.types.ts is out of date with the migrations. Run `npm run db:types` and commit it.");
    process.exit(1);
  }
  console.log("ok: database types match the migrations");
} else {
  writeFileSync(out, types);
  console.log("wrote src/lib/database.types.ts");
}
