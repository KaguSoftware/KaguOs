import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { RateLimiter } from "@/lib/fin/mcp/limiter";
import { parseList } from "@/lib/platform-api/query";
import { explain, runApi } from "@/lib/platform-api/run";
import { registerPlatformTools } from "@/lib/platform-api/tools";

const list = (q: string) => parseList(new URLSearchParams(q));

describe("parseList", () => {
  it("reads filters, order and paging", () => {
    expect(list("status=active&due_on.lt=2027-01-01&state.in=todo,doing&order=-created_at&limit=10&offset=20&columns=id,name")).toEqual({
      filters: [
        { column: "status", op: "eq", value: "active" },
        { column: "due_on", op: "lt", value: "2027-01-01" },
        { column: "state", op: "in", value: ["todo", "doing"] },
      ],
      columns: ["id", "name"],
      order: "created_at",
      descending: true,
      limit: 10,
      offset: 20,
    });
  });
  it("refuses what it doesn't know instead of ignoring it", () => {
    expect(list("status.like=x")).toHaveProperty("error");
    expect(list("limit=-1")).toHaveProperty("error");
  });
});

describe("explain", () => {
  it("passes on a rule's own sentence and hides everything unforeseen", () => {
    expect(explain({ code: "P0002", message: "Nothing changed." })).toEqual({ status: 404, message: "Nothing changed." });
    expect(explain({ code: "42501", message: 'new row violates row-level security policy for table "x"' }).message).not.toContain("policy");
    expect(explain({ code: "XX000", message: "secret internals" })).toEqual({ status: 500, message: "Something went wrong on the server." });
  });
});

describe("creating", () => {
  async function sent(op: "create" | "update", table: string, values: Record<string, unknown>) {
    const rpc = vi.fn(async (_fn: string, args: { p_args: { values: unknown } }) => ({ data: args, error: null }));
    const byId = { maybeSingle: async () => ({ data: { user_id: "me" }, error: null }) };
    const db = { rpc, from: () => ({ select: () => ({ eq: () => byId }) }) };
    await runApi(db as never, "k", op, table, { values });
    return rpc.mock.calls[0][1].p_args.values;
  }

  it("names the key's owner as author where the database asks for one", async () => {
    expect(await sent("create", "projects", { name: "p" })).toEqual({ name: "p", created_by: "me" });
    expect(await sent("create", "idea_votes", { idea_id: "i" })).toEqual({ idea_id: "i", user_id: "me" });
  });
  it("leaves everything else as sent", async () => {
    expect(await sent("create", "projects", { name: "p", created_by: "x" })).toEqual({ name: "p", created_by: "x" });
    expect(await sent("create", "sprints", { title: "s" })).toEqual({ title: "s" });
    expect(await sent("create", "projects", {})).toEqual({});
    expect(await sent("update", "projects", { name: "p" })).toEqual({ name: "p" });
  });
});

describe("platform tools", () => {
  type Handler = (args: unknown, ctx: unknown) => Promise<{ content: { text: string }[]; isError?: boolean }>;
  function setup(limit = 100) {
    const tools: Record<string, Handler> = {};
    const run = vi.fn(async (_key: string, op: string) => ({
      ok: true as const,
      data: op === "list" ? { rows: [{ id: "1", name: "Old" }], total: 1, offset: 0 } : { id: "1" },
    }));
    registerPlatformTools(
      { registerTool: (name: string, _def: unknown, handler: Handler) => (tools[name] = handler) } as never,
      { run, limiter: new RateLimiter(limit, 60_000) }
    );
    return { tools, run };
  }
  const auth = { http: { authInfo: { extra: { keyId: "k" } } } };

  it("changes nothing until confirmed, and previews what would be lost", async () => {
    const { tools, run } = setup();
    const args = { table: "projects", key: { id: "1" }, values: { name: "New" }, confirm: false };
    const preview = await tools.platform_update(args, auth);
    expect(preview.content[0].text).toContain('{"name":{"from":"Old","to":"New"}}');
    await tools.platform_delete({ table: "projects", key: { id: "1" }, confirm: false }, auth);
    await tools.platform_create({ table: "projects", values: {}, confirm: false }, auth);
    await tools.platform_action({ action: "team_decide", arguments: {}, confirm: false }, auth);
    expect(run.mock.calls.every(([, op]) => op === "list")).toBe(true);
    await tools.platform_update({ ...args, confirm: true }, auth);
    expect(run).toHaveBeenLastCalledWith("k", "update", "projects", { key: { id: "1" }, values: { name: "New" } });
  });
  it("needs a key and respects the limit", async () => {
    const { tools, run } = setup(1);
    expect((await tools.platform_list({ table: "projects" }, {})).isError).toBe(true);
    expect(run).not.toHaveBeenCalled();
    await tools.platform_list({ table: "projects" }, auth);
    expect((await tools.platform_list({ table: "projects" }, auth)).isError).toBe(true);
  });
});
