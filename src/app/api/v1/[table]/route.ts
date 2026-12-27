import { apiError, readObject, serve } from "@/lib/platform-api/http";
import { parseList } from "@/lib/platform-api/query";

export const maxDuration = 60;

type Ctx = { params: Promise<{ table: string }> };

/** GET /api/v1/projects?status=active&order=-created_at&limit=50 */
export const GET = (request: Request, { params }: Ctx) =>
  serve(request, async () => {
    const args = parseList(new URL(request.url).searchParams);
    if ("error" in args) return apiError(400, args.error);
    return { op: "list", target: (await params).table, args };
  });

/** POST /api/v1/projects with the new row's values. */
export const POST = (request: Request, { params }: Ctx) =>
  serve(request, async () => {
    const values = await readObject(request);
    if (values instanceof Response) return values;
    return { op: "create", target: (await params).table, args: { values } };
  });
