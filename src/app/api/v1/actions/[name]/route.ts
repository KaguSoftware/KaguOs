import { readObject, serve } from "@/lib/platform-api/http";

export const maxDuration = 60;

/** POST /api/v1/actions/team_decide {"p_body": "…"}: things with rules of their own. */
export const POST = (request: Request, { params }: { params: Promise<{ name: string }> }) =>
  serve(request, async () => {
    const args = await readObject(request);
    if (args instanceof Response) return args;
    return { op: "call", target: (await params).name, args };
  });
