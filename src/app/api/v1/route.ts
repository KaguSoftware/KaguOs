import { serve } from "@/lib/platform-api/http";

export const maxDuration = 60;

/** GET /api/v1: every table, column and action this key can use. */
export const GET = (request: Request) => serve(request, async () => ({ op: "catalog" }));
