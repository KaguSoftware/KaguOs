"use client";

import { useEffect, useRef, useState } from "react";
import { ImagePlus, Loader2, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { recordResult, type RecordResultOutcome } from "@/lib/actions/testing";
import {
  ALLOWED_IMAGE_TYPES,
  MAX_IMAGES_PER_TASK,
  MAX_IMAGE_BYTES,
} from "@/lib/debug-images";
import { ENV_LABEL, ENVIRONMENTS, formatGroup } from "@/lib/testing";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Sheet } from "@/components/ui/sheet";
import { isTouchDevice } from "@/lib/use-touch";
import { useToast } from "@/components/ui/toast";
import type { CaseSummary } from "@/components/testing/cases";
import { useAttempt } from "@/components/testing/use-attempt";
import type { DebugPriority, TestEnvironment } from "@/lib/types";

const PRIORITIES: { key: DebugPriority; label: string }[] = [
  { key: "low", label: "Low" },
  { key: "medium", label: "Medium" },
  { key: "high", label: "High" },
  { key: "urgent", label: "Urgent" },
];

type Staged = { file: File; preview: string };

function measure(file: File): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new window.Image();
    img.onload = () => {
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      resolve(null);
      URL.revokeObjectURL(url);
    };
    img.src = url;
  });
}

/**
 * "It doesn't work" → a debug task. Asks for the three things a developer
 * needs and a bare "broken" never carries: what actually happened, where, and a
 * picture. Screenshots are staged locally and uploaded on send, straight into
 * `debug/testing/<caseId>/…`, so the same objects show on the Debug board.
 */
export function FailSheet({
  open,
  testCase,
  defaultEnv,
  onClose,
  onSent,
}: {
  open: boolean;
  testCase: CaseSummary;
  defaultEnv: TestEnvironment;
  onClose: () => void;
  /** Recorded, against this environment and this Debug task. */
  onSent: (environment: TestEnvironment, taskId: string | null) => void;
}) {
  const toast = useToast();
  const attempt = useAttempt();
  // Seeded once per mount. CaseRow keys this sheet on its open count, so each
  // open re-seeds env from the current "Testing on" and starts a clean form.
  const [note, setNote] = useState("");
  const [env, setEnv] = useState<TestEnvironment>(defaultEnv);
  const [priority, setPriority] = useState<DebugPriority>("medium");
  const [staged, setStaged] = useState<Staged[]>([]);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const linked = Boolean(testCase.debug_task_id);

  // Every preview blob ever made, freed when the sheet goes away. Tracked in
  // the handlers, not synced from state during render.
  const previews = useRef<Set<string>>(new Set());
  useEffect(() => {
    const all = previews.current;
    return () => all.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  function stage(files: FileList | null) {
    if (!files) return;
    const next = [...staged];
    for (const file of Array.from(files)) {
      if (next.length >= MAX_IMAGES_PER_TASK) {
        toast.error(`Up to ${MAX_IMAGES_PER_TASK} screenshots.`);
        break;
      }
      if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
        toast.error(`${file.name} isn't a PNG, JPEG, WebP or GIF.`);
        continue;
      }
      if (file.size > MAX_IMAGE_BYTES) {
        toast.error(`${file.name} is over 5MB.`);
        continue;
      }
      const preview = URL.createObjectURL(file);
      previews.current.add(preview);
      next.push({ file, preview });
    }
    setStaged(next);
    if (fileRef.current) fileRef.current.value = "";
  }

  /** All of them or none: sending without one would lose it as the sheet closes. */
  async function upload() {
    const supabase = createClient();
    const images: { path: string; width: number | null; height: number | null }[] = [];
    for (const { file } of staged) {
      const size = await measure(file);
      const ext =
        (file.name.split(".").pop() ?? "png").toLowerCase().replace(/[^a-z0-9]/g, "") ||
        "png";
      const path = `testing/${testCase.id}/${crypto.randomUUID()}.${ext}`;
      const { error } = await supabase.storage.from("debug").upload(path, file);
      if (error) {
        // No result will ever point at the ones that did upload.
        if (images.length > 0) {
          await supabase.storage.from("debug").remove(images.map((i) => i.path));
        }
        return { ok: false as const, message: `${file.name} didn't upload: ${error.message}` };
      }
      images.push({ path, width: size?.width ?? null, height: size?.height ?? null });
    }

    return { ok: true as const, images };
  }

  async function send() {
    setBusy(true);
    // The uploads can fail the same way the action can; either way the note and
    // the screenshots stay in place for another try.
    const res = await attempt<RecordResultOutcome>(async () => {
      const uploaded = await upload();
      if (!uploaded.ok) return uploaded;
      return recordResult(testCase.id, {
        status: "fail",
        environment: env,
        note,
        priority,
        images: uploaded.images,
      });
    });
    setBusy(false);
    if (!res) return;
    toast.success(res.message);
    onSent(env, res.taskId ?? null);
    staged.forEach((s) => URL.revokeObjectURL(s.preview));
    setStaged([]);
    setNote("");
    onClose();
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      dismissible={!busy}
      title="Doesn't work"
      // Desktop starts in the note; a phone shouldn't raise the keyboard
      // before the person taps it.
      initialFocus={isTouchDevice() ? undefined : noteRef}
      footer={
        <div className="flex gap-2 md:justify-end">
          <Button
            variant="ghost"
            className="max-md:flex-1"
            onClick={onClose}
            disabled={busy}
          >
            Cancel
          </Button>
          <Button variant="danger" className="max-md:flex-[2]" onClick={send} disabled={busy}>
            {busy && <Loader2 className="size-3.5 animate-spin" aria-hidden />}
            Send to Debug
          </Button>
        </div>
      }
    >
      <div
        className="space-y-4"
        onPaste={(e) => {
          const files = e.clipboardData?.files;
          if (!files || files.length === 0) return;
          e.preventDefault();
          stage(files);
        }}
      >
        <p className="line-clamp-2 text-[calc(13px*var(--text-scale,1))] text-muted">
          {testCase.area && (
            <span className="text-faint">{formatGroup(testCase.area)} › </span>
          )}
          {testCase.title}
        </p>

        <Field label="What happened?" htmlFor="fail-note">
          <Textarea
            id="fail-note"
            ref={noteRef}
            enterKeyHint="enter"
            rows={4}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && !busy) send();
            }}
            placeholder="Tapped Continue with Google, spinner forever, no error shown."
          />
        </Field>

        <div className="flex flex-wrap gap-x-6 gap-y-4">
          <div className="max-w-full">
            <p className="mb-1.5 text-[calc(13px*var(--text-scale,1))] font-medium text-muted">
              Where
            </p>
            <Segmented
              label="Environment"
              size="sm"
              options={ENVIRONMENTS.map((e) => ({ key: e, label: ENV_LABEL[e] }))}
              value={env}
              onChange={setEnv}
            />
          </div>
          {!linked && (
            <div className="max-w-full">
              <p className="mb-1.5 text-[calc(13px*var(--text-scale,1))] font-medium text-muted">
                Priority
              </p>
              <Segmented
                label="Priority"
                size="sm"
                options={PRIORITIES}
                value={priority}
                onChange={setPriority}
              />
            </div>
          )}
        </div>

        <div>
          <p className="mb-1.5 text-[calc(13px*var(--text-scale,1))] font-medium text-muted">
            Screenshots
          </p>
          {staged.length > 0 && (
            <ul className="mb-2 flex flex-wrap gap-2">
              {staged.map((s, i) => (
                <li key={s.preview} className="group relative">
                  {/* eslint-disable-next-line @next/next/no-img-element -- local blob preview */}
                  <img
                    src={s.preview}
                    alt=""
                    className="h-16 w-auto max-w-32 rounded-md border border-line object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      URL.revokeObjectURL(s.preview);
                      setStaged(staged.filter((_, j) => j !== i));
                    }}
                    aria-label="Remove screenshot"
                    className="pressable absolute -right-1.5 -top-1.5 grid size-5 place-items-center rounded-full border border-line bg-surface text-faint hover:text-danger touch:after:absolute touch:after:-inset-3 touch:after:content-['']"
                  >
                    <X className="size-3" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <input
            ref={fileRef}
            type="file"
            accept={ALLOWED_IMAGE_TYPES.join(",")}
            multiple
            className="hidden"
            onChange={(e) => stage(e.target.files)}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="chrome pressable inline-flex items-center gap-1.5 text-[calc(13px*var(--text-scale,1))] text-faint transition-colors duration-150 hover:text-muted touch:min-h-11 touch:text-muted"
          >
            <ImagePlus className="size-3.5" aria-hidden />
            Attach image
          </button>
          <span className="ms-2 text-[calc(11px*var(--text-scale,1))] text-faint touch:hidden">
            or paste a screenshot
          </span>
        </div>

        <p className="text-[calc(12px*var(--text-scale,1))] text-faint">
          {linked
            ? "This check already has a Debug task. The failure is added to it, or reopens it if it was marked done."
            : "Files a fix on this project's Debug board, with the steps and what should happen filled in."}
        </p>
      </div>
    </Sheet>
  );
}
