"use client";

import { useId, useState, useSyncExternalStore } from "react";
import { Check, Clapperboard, Copy, Download, ExternalLink, FileText, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { CURRENT_ACCENT } from "@/lib/section-accent";
import { buttonClasses, cn } from "@/lib/utils";

/**
 * The one-line installers, copied from Kagu Video (app/components/offline.tsx
 * INSTALL_MAC / INSTALL_WINDOWS). Keep them in step with that file.
 */
const INSTALL = {
  mac: {
    where: "Mac",
    shell: "Terminal",
    command:
      "curl -fsSL https://raw.githubusercontent.com/KaguSoftware/Kagu-video/main/scripts/install-helper.sh | bash",
  },
  windows: {
    where: "Windows PC",
    shell: "PowerShell (no administrator needed)",
    command:
      "irm https://raw.githubusercontent.com/KaguSoftware/Kagu-video/main/scripts/install-helper.ps1 | iex",
  },
} as const;
type OS = keyof typeof INSTALL;

const CLAUDE_CODE_SETUP = "https://docs.claude.com/en/docs/claude-code/setup";

/**
 * What the frame may do. The helper listens on this computer (127.0.0.1), and
 * Chrome only lets a cross-origin frame reach it when the page delegates the
 * permission: `local-network-access` is Chrome 142's name, `local-network` and
 * `loopback-network` the split names from Chrome 145. Unknown names are ignored,
 * so all three go in. The rest: copy buttons, the video player's fullscreen,
 * audio previews.
 */
const FRAME_ALLOW =
  "local-network-access; local-network; loopback-network; clipboard-write; fullscreen; autoplay";

/** "mac" on the server and until the browser says otherwise, so both renders agree. */
function useOS(): OS {
  return useSyncExternalStore(
    () => () => {},
    () => (/Windows/i.test(navigator.userAgent) ? "windows" : "mac"),
    () => "mac"
  );
}

export function VideoStudio({ src }: { src: string }) {
  const [installOpen, setInstallOpen] = useState(false);
  // The frame navigates on its own, so jumping to a page means remounting it:
  // `path` says where, `visit` makes the same jump twice still a jump.
  const [frame, setFrame] = useState({ path: "", visit: 0 });
  const [loaded, setLoaded] = useState(false);
  const panelId = useId();

  function go(path: string) {
    setLoaded(false);
    setFrame((f) => ({ path, visit: f.visit + 1 }));
  }

  return (
    // Fills the viewport between the shell's bars (phone: top bar and tab bar;
    // desktop: the team bar), the same frame as Messages (messages/layout.tsx).
    <div className="flex h-[calc(100dvh-var(--navbar-h,var(--header-h,0px))-var(--tabbar-h,0px))] min-h-0 flex-col md:h-[calc(100dvh-var(--teambar-h,0px))]">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-4 py-2.5 md:px-6">
        <div className="mr-auto flex min-w-0 items-center gap-2.5">
          <Clapperboard className="size-4 shrink-0" style={{ color: CURRENT_ACCENT }} aria-hidden />
          <h1 className="truncate text-[calc(15px*var(--text-scale,1))] font-semibold uppercase tracking-tight">
            Kagu Video
          </h1>
        </div>
        <div className="flex items-center gap-1.5">
          <Button size="sm" variant="ghost" onClick={() => go("/new?group=learn")}>
            <FileText className="size-3.5" aria-hidden />
            From a lecture
          </Button>
          <Button
            size="sm"
            variant={installOpen ? "outline" : "ghost"}
            aria-expanded={installOpen}
            aria-controls={panelId}
            onClick={() => setInstallOpen((o) => !o)}
          >
            <Download className="size-3.5" aria-hidden />
            Install the helper
          </Button>
          <a
            href={src + frame.path}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Open Kagu Video in a new tab"
            title="Open in a new tab"
            className={buttonClasses("ghost", "sm")}
          >
            <ExternalLink className="size-3.5" aria-hidden />
            <span className="hidden sm:inline">New tab</span>
          </a>
        </div>
      </header>

      {installOpen && <InstallSteps id={panelId} onClose={() => setInstallOpen(false)} />}

      <div className="relative min-h-0 flex-1">
        {!loaded && (
          <p
            className="absolute inset-0 grid place-items-center text-[calc(13px*var(--text-scale,1))] text-faint"
            aria-live="polite"
          >
            Opening Kagu Video…
          </p>
        )}
        <iframe
          key={frame.visit}
          src={src + frame.path}
          title="Kagu Video"
          allow={FRAME_ALLOW}
          onLoad={() => setLoaded(true)}
          className={cn(
            "absolute inset-0 size-full border-0 bg-bg transition-opacity duration-200 ease-mac",
            loaded ? "opacity-100" : "opacity-0"
          )}
        />
      </div>
    </div>
  );
}

function InstallSteps({ id, onClose }: { id: string; onClose: () => void }) {
  const os = useOS();
  const mine = INSTALL[os];
  const theirs = INSTALL[os === "mac" ? "windows" : "mac"];
  const headingId = `${id}-heading`;

  return (
    <section
      id={id}
      aria-labelledby={headingId}
      className="border-b border-line bg-surface px-4 py-5 md:px-6 motion-safe:animate-[page-in_250ms_var(--ease-mac)_both]"
    >
      <div className="flex max-w-3xl items-start justify-between gap-4">
        <div className="min-w-0">
          <h2
            id={headingId}
            className="text-[calc(18px*var(--text-scale,1))] font-semibold tracking-tight"
          >
            Install the helper
          </h2>
          <p className="mt-1 max-w-[70ch] text-[calc(13px*var(--text-scale,1))] text-muted">
            Kagu Video works on your own computer: Claude writes, the voice speaks and the video
            renders there, and your projects stay on its disk. The helper is the part that does
            this. Install it once on each computer; it starts by itself when you log in.
          </p>
        </div>
        <Button size="sm" variant="ghost" onClick={onClose} aria-label="Close install steps">
          <X className="size-3.5" aria-hidden />
        </Button>
      </div>

      <ol className="mt-5 max-w-3xl space-y-5 text-[calc(13px*var(--text-scale,1))]">
        <Step n={1}>
          <p className="text-ink">Install Claude Code and sign in to your account.</p>
          <p className="mt-0.5 text-muted">
            Claude writes the scripts through it.{" "}
            <a
              href={CLAUDE_CODE_SETUP}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary-dim underline-offset-2 hover:underline"
            >
              Setup guide
            </a>
          </p>
        </Step>
        <Step n={2}>
          <p className="text-ink">
            On this {mine.where}, paste this into {mine.shell}:
          </p>
          <CommandLine text={mine.command} />
          <p className="mt-3 text-faint">On a {theirs.where} instead:</p>
          <CommandLine text={theirs.command} />
        </Step>
        <Step n={3}>
          <p className="text-ink">
            When Chrome asks to reach devices on your local network, allow it.
          </p>
          <p className="mt-0.5 text-muted">
            That is how this page talks to the helper. Kagu Video below finds it by itself once it
            is running. Safari blocks this; use Chrome, Edge or Firefox.
          </p>
        </Step>
      </ol>
    </section>
  );
}

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-2">
      <span className="font-mono text-faint tabular-nums">{n}</span>
      <div className="min-w-0">{children}</div>
    </li>
  );
}

function CommandLine({ text }: { text: string }) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);

  function copy() {
    navigator.clipboard?.writeText(text).then(
      () => {
        setCopied(true);
        toast.success("Copied.");
        setTimeout(() => setCopied(false), 1200);
      },
      () => toast.error("Couldn't copy.")
    );
  }

  return (
    <div className="mt-2 flex items-start gap-2 rounded-md border border-line bg-raised py-1 pr-1 pl-3">
      <code className="min-w-0 flex-1 py-1 font-mono text-[calc(12px*var(--text-scale,1))] break-all text-ink">
        {text}
      </code>
      <Button size="sm" variant="ghost" onClick={copy} aria-label="Copy command">
        {copied ? (
          <Check className="size-3.5" aria-hidden />
        ) : (
          <Copy className="size-3.5" aria-hidden />
        )}
        {copied ? "Copied" : "Copy"}
      </Button>
    </div>
  );
}
