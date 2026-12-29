# How KaguOs is put together

Where code goes, and why. For status and history see `HANDOFF.md`; for the look see `DESIGN.md`.

## The layers

Code only depends downwards. ESLint enforces the lines marked ⛔.

| Layer | Folder | What belongs there |
| --- | --- | --- |
| Pages | `src/app` | Check access, load data, lay out components. No writes. |
| Screens | `src/components/<section>` | What a person sees and clicks. ⛔ No server-only reads, no service key. |
| Writes | `src/lib/actions`, `src/lib/fin/actions` | Server actions. The only way a screen changes data. |
| Reads | `src/lib/data`, and `data.ts` or `read/` in a feature folder | Queries, through `selectOrThrow` / `rowsOrThrow`. |
| Rules | the rest of `src/lib` | Pure logic: money, dates, schedules, permissions. Tested without a database. |
| Database | `supabase/migrations` | Tables, and who may touch each row. The last word on access. |

⛔ `src/lib` never imports from `src/components` or `src/app` (types excepted). If a rule is stuck in
a screen folder, move the rule down. The client hooks that drive our own components
(`src/lib/use-*.ts`, `chat-alerts.ts`) are the one exception.

## Writing a server action

Every section write has the same shape:

```ts
"use server";

export async function renameThing(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const { stop, ctx } = await sectionWrite("work");
  if (stop) return stop;

  const id = text(formData, "id");
  if (!id) return fail("Missing thing id.");

  const { error } = await ctx.supabase.from("things").update({ name: text(formData, "name") }).eq("id", id);
  if (error) return fail(error);

  revalidatePath("/work");
  return { ok: true, message: "Saved." };
}
```

- **Guard first** (`lib/actions/guards.ts`): `sectionWrite(section)`, `sectionAdmin(section)`, or
  `financeWrite()`. Client-portal writes use `guard(projectId)` from `portal-write.ts`. Actions that
  belong to no section (reminders, account) use `blockIfShowcase()`.
- **Refuse with `fail()`** (`lib/action-result.ts`). It takes a sentence or a Supabase error, so
  what people see for a database failure can be changed in one place.
- **Read the form with `lib/form-data.ts`**: `text`, `textOrNull`, `oneOf`, `intField`, `minorOrNull`.
- **Create and update share one field reader** when the form is the same. See `management.ts`.
- **A file with `"use server"` exports only actions.** Every export becomes an endpoint a browser can
  call, so shared helpers go in a plain file beside it (`debug/shared.ts`).

When an action file covers more than one subject, make it a folder with one file per subject, as in
`actions/learn`, `actions/messages`, `actions/debug` and `actions/work`.

## Shared pieces, so there is only one of each

| Need | Use |
| --- | --- |
| Today's date, adding days or months | `lib/dates.ts`. `todayInIstanbul()`, never the server clock. |
| A pasted link | `cleanUrl` in `lib/clean-url.ts`; `urlOf` in `portal-write.ts` if a client will see it |
| Row shapes | `lib/types`, one file per section. Finance has its own `lib/fin/types.ts`. |
| Client input questions | `lib/intake`, one file per pack |
| Size of a picked image | `lib/measure-image.ts` |
| Notifying people | `lib/actions/notify.ts` |
| Saying that an unattended job worked or failed | `reportCheck` in `lib/system/checks.ts` |

## Two finance systems

- `/finance` is the current one: `src/lib/fin`, `src/components/finance`, tables `fin_*`. Money is
  whole kuruş or cents. The screens and the API share `lib/fin/service`, so both follow the same rules.
- The older ledger (table `transactions`, `lib/finance.ts`) has no page of its own since 2026-12-29;
  `/management/finance` redirects to `/finance`. Its data stays in the database and only Marketing
  expenses still write to it (their exchange rates are edited on Marketing's Budget tab). Contract
  actions are still in `lib/actions/management.ts`.

## Database types

`src/lib/database.types.ts` is generated from the migrations, never edited. Every Supabase client is
typed with it, and the row types in `lib/types`, `lib/fin/types` and `lib/agreed/types` are built on
it (`lib/db-row.ts`). After adding a migration, run `npm run db:types` (needs Docker) and commit the
result. The database check in CI fails if it is out of date. Status words come from each column's
CHECK constraint.

## Checks

`npm run typecheck`, `npm run lint`, `npm test`, `npm run build`. All four should pass before a push.
GitHub runs these and more on every push: see [ci-cd.md](ci-cd.md).
