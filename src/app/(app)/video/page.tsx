import type { Metadata } from "next";
import { Clapperboard } from "lucide-react";
import { getSessionContext } from "@/lib/data/session";
import { PageHeader } from "@/components/shell/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { VideoStudio } from "@/components/video/video-studio";

export const metadata: Metadata = { title: "Video" };

const KAGU_VIDEO_URL = (
  process.env.NEXT_PUBLIC_KAGU_VIDEO_URL?.trim() || "https://kagu-video.vercel.app"
).replace(/\/$/, "");

/**
 * Kagu Video, inside KaguOs. The page frames the hosted Kagu Video site; the
 * work (Claude, the voice, the renders) runs on the viewer's own computer in
 * the Kagu Video helper, so there's no data here and no section gate. Clients
 * never reach this route: the (app) layout sends them to the portal.
 */
export default async function VideoPage() {
  const ctx = await getSessionContext();

  // The framed site shows whatever lives on this computer's helper, which is
  // real work, not demo data. Video is full-bleed, so this branch brings back
  // the usual column.
  if (ctx.showcase) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 py-6 md:px-8 md:py-10">
        <PageHeader title="Kagu Video" />
        <EmptyState
          icon={Clapperboard}
          title="Not available in showcase"
          hint="Kagu Video shows the real projects on this computer, so the demo keeps it closed."
        />
      </div>
    );
  }

  return <VideoStudio src={KAGU_VIDEO_URL} />;
}
