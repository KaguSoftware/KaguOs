import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { errorOut, type ToolOut } from "@/lib/fin/mcp/format";
import type { RateLimiter } from "@/lib/fin/mcp/limiter";
import type { ApiOp, ApiOutcome } from "@/lib/platform-api/run";

export type PlatformRun = (keyId: string, op: ApiOp, target?: string, args?: Record<string, unknown>) => Promise<ApiOutcome>;

const READ = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;
const WRITE = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false } as const;

const table = z.string().min(1).max(80).describe("A table name from platform_describe.");
const key = z
  .record(z.string(), z.union([z.string(), z.number()]))
  .describe('The row\'s whole key, usually {"id": "…"}. platform_describe names the key columns.');
const values = z.record(z.string(), z.unknown()).describe("Column names and their new values.");
const confirm = z
  .boolean()
  .default(false)
  .describe("false (default) = PREVIEW, nothing is saved. true = really do it. Show the preview to the user first.");

// Not toResult(): its money formatting is for finance rows.
const text = (out: ToolOut) => ({
  content: [{ type: "text" as const, text: out.data === undefined ? out.summary : `${out.summary}\n${JSON.stringify(out.data)}` }],
  ...(out.isError ? { isError: true } : {}),
});

/**
 * Generic tools over every table the key's owner can open. What a key may do is
 * decided in the database (0102), so a refusal arrives as an ordinary answer.
 */
export function registerPlatformTools(server: McpServer, deps: { run: PlatformRun; limiter: RateLimiter }): string[] {
  const names: string[] = [];

  function define<S extends z.ZodType>(def: {
    name: string;
    title: string;
    description: string;
    input: S;
    annotations: Record<string, boolean>;
    run: (args: z.output<S>, call: (op: ApiOp, target?: string, args?: Record<string, unknown>) => Promise<ApiOutcome>) => Promise<ToolOut>;
  }) {
    names.push(def.name);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (server as any).registerTool(
      def.name,
      { title: def.title, description: def.description, inputSchema: def.input, annotations: def.annotations },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      async (args: any, ctx: any) => {
        const keyId = ctx?.http?.authInfo?.extra?.keyId as string | undefined;
        if (!keyId) return text(errorOut("Not authenticated."));
        if (!deps.limiter.take(keyId)) return text(errorOut("At most 120 requests a minute for each key. Wait a moment."));
        try {
          return text(await def.run(args, (op, target, a) => deps.run(keyId, op, target, a)));
        } catch (e) {
          console.error(`[mcp] ${def.name}:`, e instanceof Error ? e.message : "failed");
          return text(errorOut("The server hit an unexpected error."));
        }
      }
    );
  }

  const failed = (res: Extract<ApiOutcome, { ok: false }>) => errorOut(`Not done: ${res.message}`);

  define({
    name: "platform_describe",
    title: "What KaguOS holds",
    description:
      "Every table and action this key can use, with key columns, column types and which are required. Call it first. With `table` it describes just that one.",
    input: z.object({ table: table.optional() }),
    annotations: READ,
    run: async (a, call) => {
      const res = await call("catalog", a.table);
      if (!res.ok) return failed(res);
      const data = res.data as { tables: { name: string; access: string }[]; actions: { name: string }[] };
      if (data.tables.length === 0) return errorOut("This key opens no such table.");
      // The full column list of 60 tables is noise until one is chosen.
      return a.table
        ? { summary: `Table ${a.table}.`, data: data.tables[0] }
        : {
            summary: `${data.tables.length} tables and ${data.actions.length} actions. Ask again with a table name for its columns.`,
            data: { tables: Object.fromEntries(data.tables.map((t) => [t.name, t.access])), actions: data.actions },
          };
    },
  });

  define({
    name: "platform_list",
    title: "Read rows",
    description:
      "Read rows of any table, filtered, sorted and paged (at most 200 at a time; `total` is the full count). Also the way to read one row: filter on its id.",
    input: z.object({
      table,
      columns: z.array(z.string()).optional().describe("Only these columns. Default all."),
      filters: z
        .array(
          z.object({
            column: z.string(),
            op: z.enum(["eq", "neq", "gt", "gte", "lt", "lte", "contains", "in", "is_null"]).default("eq"),
            value: z.union([z.string(), z.number(), z.boolean(), z.array(z.union([z.string(), z.number()]))]).optional(),
          })
        )
        .optional(),
      order: z.string().optional(),
      descending: z.boolean().optional(),
      limit: z.number().int().min(1).max(200).default(50),
      offset: z.number().int().min(0).default(0),
    }),
    annotations: READ,
    run: async ({ table: name, ...args }, call) => {
      const res = await call("list", name, args);
      if (!res.ok) return failed(res);
      const data = res.data as { rows: unknown[]; total: number; offset: number };
      return { summary: `${data.rows.length} of ${data.total} row(s) of ${name}, from ${data.offset}.`, data: data.rows };
    },
  });

  define({
    name: "platform_create",
    title: "Add a row",
    description: "Add one row to a table. Takes confirm (default false = preview only).",
    input: z.object({ table, values, confirm }),
    annotations: WRITE,
    run: async (a, call) => {
      if (!a.confirm) return { summary: `PREVIEW, nothing was saved. Would add to ${a.table}. Call again with confirm=true.`, data: a.values };
      const res = await call("create", a.table, { values: a.values });
      return res.ok ? { summary: `SAVED to ${a.table}.`, data: res.data } : failed(res);
    },
  });

  /** The row as it is now, so a preview shows what would be lost. */
  const current = (k: Record<string, string | number>) => ({
    filters: Object.entries(k).map(([column, value]) => ({ column, op: "eq", value })),
    limit: 1,
  });

  define({
    name: "platform_update",
    title: "Change a row",
    description: "Change one row, named by its key. Only the values you send change. Takes confirm (default false = preview only).",
    input: z.object({ table, key, values, confirm }),
    annotations: { ...WRITE, destructiveHint: true },
    run: async (a, call) => {
      if (!a.confirm) {
        const now = await call("list", a.table, current(a.key));
        if (!now.ok) return failed(now);
        const row = (now.data as { rows: Record<string, unknown>[] }).rows[0];
        if (!row) return errorOut("There is no such row.");
        return {
          summary: `PREVIEW, nothing was saved. Would change ${a.table}. Call again with confirm=true.`,
          data: Object.fromEntries(Object.entries(a.values).map(([c, v]) => [c, { from: row[c] ?? null, to: v }])),
        };
      }
      const res = await call("update", a.table, { key: a.key, values: a.values });
      return res.ok ? { summary: `SAVED in ${a.table}.`, data: res.data } : failed(res);
    },
  });

  define({
    name: "platform_delete",
    title: "Delete a row",
    description:
      "Delete one row for good, together with what hangs off it. Takes confirm (default false = preview only). Never confirm unless the user said yes to this exact row.",
    input: z.object({ table, key, confirm }),
    annotations: { ...WRITE, destructiveHint: true },
    run: async (a, call) => {
      if (!a.confirm) {
        const now = await call("list", a.table, current(a.key));
        if (!now.ok) return failed(now);
        const row = (now.data as { rows: unknown[] }).rows[0];
        if (!row) return errorOut("There is no such row.");
        return { summary: `PREVIEW, nothing was deleted. Would delete this from ${a.table}. Call again with confirm=true.`, data: row };
      }
      const res = await call("delete", a.table, { key: a.key });
      return res.ok ? { summary: `DELETED from ${a.table}.`, data: res.data } : failed(res);
    },
  });

  define({
    name: "platform_action",
    title: "Run an action",
    description:
      "Agreed decisions, votes and to-dos (team_* tables) change only through actions: team_give, team_decide, team_ask and so on. Test results are recorded with record_test_result. Agreed meetings and their notes are ordinary rows in team_meetings. platform_describe lists them with their arguments. Takes confirm (default false = preview only).",
    input: z.object({ action: z.string().min(1).max(80), arguments: z.record(z.string(), z.unknown()).default({}), confirm }),
    annotations: WRITE,
    run: async (a, call) => {
      if (!a.confirm) return { summary: `PREVIEW, nothing was saved. Would run ${a.action}. Call again with confirm=true.`, data: a.arguments };
      const res = await call("call", a.action, a.arguments);
      return res.ok ? { summary: `DONE: ${a.action}.`, data: res.data } : failed(res);
    },
  });

  return names;
}
