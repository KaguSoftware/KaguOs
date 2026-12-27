import { apiError, readObject, serve } from "@/lib/platform-api/http";
import { apiDb, runApi } from "@/lib/platform-api/run";

export const maxDuration = 60;

/** One row by its `id`. Tables keyed by two columns are read with filters. */
type Ctx = { params: Promise<{ table: string; id: string }> };

export const GET = (request: Request, { params }: Ctx) =>
  serve(request, async (key) => {
    const { table, id } = await params;
    const res = await runApi(apiDb(), key.keyId, "list", table, {
      filters: [{ column: "id", op: "eq", value: id }],
      limit: 1,
    });
    if (!res.ok) return apiError(res.status, res.message);
    const row = (res.data as { rows: unknown[] }).rows[0];
    return row
      ? Response.json({ data: row }, { headers: { "Cache-Control": "no-store" } })
      : apiError(404, "There is no such row.");
  });

export const PATCH = (request: Request, { params }: Ctx) =>
  serve(request, async () => {
    const { table, id } = await params;
    const values = await readObject(request);
    if (values instanceof Response) return values;
    return { op: "update", target: table, args: { key: { id }, values } };
  });

export const DELETE = (request: Request, { params }: Ctx) =>
  serve(request, async () => {
    const { table, id } = await params;
    return { op: "delete", target: table, args: { key: { id } } };
  });
