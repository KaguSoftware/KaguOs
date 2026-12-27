import type { Metadata } from "next";
import Link from "next/link";
import { LinkPending } from "@/components/shell/route-progress";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { canWrite, requireSection } from "@/lib/data/session";
import { getMembersMap } from "@/lib/data/members";
import { rowsOrThrow, selectOrThrow } from "@/lib/data/query";
import { LiveRefresh } from "@/components/shell/live-refresh";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/shell/page-header";
import { PostFields } from "@/components/marketing/post-fields";
import { POST_STATUS_HINTS, POST_STATUS_LABELS, POST_STATUS_TONE } from "@/lib/posts";
import type { Client, MarketingPost } from "@/lib/types";

export const metadata: Metadata = { title: "Post" };

/** One post: its fields, its advance button, the way back to its client. */
export default async function PostPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const ctx = await requireSection("marketing");
  const writable = canWrite(ctx, "marketing");

  const [{ data: post }, members] = await Promise.all([
    selectOrThrow(
      ctx.supabase.from("marketing_posts").select("*").eq("id", id).eq("is_demo", ctx.showcase).maybeSingle(),
      "post"
    ),
    getMembersMap(ctx.supabase),
  ]);

  if (!post) notFound();
  const row = post as MarketingPost;

  // Second wave, keyed on values that only exist once the post came back.
  const [{ data: client }, campaigns] = await Promise.all([
    selectOrThrow(
      ctx.supabase
        .from("clients")
        .select("id, name")
        .eq("id", row.client_id)
        .eq("is_demo", ctx.showcase)
        .maybeSingle(),
      "post: client"
    ),
    rowsOrThrow(
      ctx.supabase
        .from("marketing_campaigns")
        .select("id, name")
        .eq("client_id", row.client_id)
        .eq("is_demo", ctx.showcase)
        .neq("status", "done")
        .order("name"),
      "post: campaigns"
    ),
  ]);

  return (
    <>
      <LiveRefresh tables={["marketing_posts"]} />

      <div>
        <Link
          href={`/marketing/clients/${row.client_id}`}
          className="inline-flex items-center gap-1.5 text-[calc(13px*var(--text-scale,1))] max-md:hidden text-muted transition-colors duration-150 hover:text-ink"
        >
          <ArrowLeft className="size-3.5" aria-hidden />
          {(client as Pick<Client, "name"> | null)?.name ?? "Client"}
          <LinkPending />
        </Link>
        {/* Below md the back chevron in the nav bar replaces the text link. */}
        <div className="md:mt-3">
          <PageHeader
            text
            back={`/marketing/clients/${row.client_id}`}
            title={row.title}
            description={POST_STATUS_HINTS[row.status]}
            action={
              <Badge tone={POST_STATUS_TONE[row.status]}>
                {POST_STATUS_LABELS[row.status]}
              </Badge>
            }
          />
        </div>
      </div>

      <div className="mx-auto max-w-2xl lg:mx-0">
        <PostFields
          post={row}
          campaigns={campaigns as { id: string; name: string }[]}
          members={members}
          canWrite={writable}
        />
      </div>
    </>
  );
}
