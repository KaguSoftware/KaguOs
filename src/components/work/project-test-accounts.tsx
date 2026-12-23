"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  Check,
  Copy,
  FlaskConical,
  ImagePlus,
  KeyRound,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import {
  addTestAccount,
  addTestAccountImage,
  deleteTestAccount,
  deleteTestAccountImage,
  renameTestAccountCategory,
  setTestAccountCategoryPassword,
  updateTestAccount,
} from "@/lib/actions/test-accounts";
import {
  ALLOWED_IMAGE_TYPES,
  MAX_IMAGE_BYTES,
  MAX_TEST_ACCOUNT_IMAGES,
  TEST_ACCOUNTS_BUCKET,
  THUMB_TRANSFORM,
} from "@/lib/test-accounts";
import { createClient } from "@/lib/supabase/client";
import { Button, ConfirmButton } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Skeleton } from "@/components/ui/skeleton";
import { Lightbox } from "@/components/ui/lightbox";
import { useAction } from "@/lib/use-action";
import { useToast } from "@/components/ui/toast";
import { useDesktopFocus } from "@/components/work/desktop-focus";
import { cn } from "@/lib/utils";
import type {
  ProjectTestAccount,
  ProjectTestAccountCategory,
  ProjectTestAccountImage,
} from "@/lib/types";

/** Category name → its shared password, for the categories that have one. */
type SharedPasswords = Record<string, string>;

/** The shared password for a category name, matched the way the server snaps names. */
function sharedFor(shared: SharedPasswords, category: string | null) {
  if (!category) return null;
  const key = category.trim().replace(/\s+/g, " ").toLowerCase();
  const hit = Object.keys(shared).find((k) => k.toLowerCase() === key);
  return hit ? shared[hit] : null;
}

/**
 * Logins for trying out the app a project builds: a shared list anyone on the
 * Work team can add to or fix, grouped into categories made up on the spot
 * ("Admin accounts", "Customers"…), plus screenshots for when the accounts
 * already live in a spreadsheet. Plain text on purpose. These aren't our
 * secrets (see Credentials above for those), they're fixtures everyone needs
 * to copy fast.
 */
export function ProjectTestAccounts({
  projectId,
  accounts,
  categorySettings,
  images,
}: {
  projectId: string;
  accounts: ProjectTestAccount[];
  categorySettings: ProjectTestAccountCategory[];
  images: ProjectTestAccountImage[];
}) {
  const shared: SharedPasswords = {};
  for (const c of categorySettings) if (c.password) shared[c.name] = c.password;

  // Which form is open: the header's Add, or a group's "+ Add" (keyed by its
  // category, "" for uncategorised). One at a time keeps the panel readable.
  const [adding, setAdding] = useState<{
    category: string | null;
    /** Opened from a group's "+ Add" (form shows in that group). */
    inGroup: boolean;
  } | null>(null);

  // Groups in order of first use, uncategorised last. Accounts arrive sorted
  // by created_at, so first appearance is first use.
  const groups = new Map<string | null, ProjectTestAccount[]>();
  for (const a of accounts) {
    const list = groups.get(a.category) ?? [];
    list.push(a);
    groups.set(a.category, list);
  }
  const ordered = [...groups.entries()].sort(
    ([a], [b]) => Number(a === null) - Number(b === null)
  );
  const categories = ordered
    .map(([c]) => c)
    .filter((c): c is string => c !== null);
  // With no categories at all, a lone "Other" header would just be noise.
  const flat = categories.length === 0;

  const empty = accounts.length === 0 && images.length === 0 && !adding;
  // A group's form shows in the group; the header's, or one whose group just
  // emptied out from under it, shows at the top.
  const headerForm =
    adding !== null && (!adding.inGroup || !groups.has(adding.category));

  return (
    <Panel>
      <PanelHeader
        title="Test accounts"
        action={
          !adding && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setAdding({ category: null, inGroup: false })}
            >
              <Plus className="size-3.5" aria-hidden />
              Add
            </Button>
          )
        }
      />

      <div className="p-4">
        <p className="mb-3 flex items-start gap-1.5 text-xs text-faint">
          <FlaskConical className="mt-0.5 size-3 shrink-0" aria-hidden />
          Logins for testing the app, shared with the Work team. Anyone can add,
          fix or remove one. Use fake accounts only, never a real user&apos;s.
        </p>

        {/* The header's Add (or a group's, if that group just emptied). */}
        {headerForm && (
          <AccountForm
            projectId={projectId}
            categories={categories}
            shared={shared}
            defaultCategory={adding.category}
            onDone={() => setAdding(null)}
          />
        )}

        {empty && (
          <p className="py-4 text-center text-[calc(13px*var(--text-scale,1))] text-faint">
            No test accounts yet. Add one, or attach a screenshot of your list.
          </p>
        )}

        <div className="space-y-4">
          {ordered.map(([category, list]) => (
            <CategoryGroup
              key={category ?? ""}
              projectId={projectId}
              category={category}
              accounts={list}
              categories={categories}
              shared={shared}
              flat={flat}
              adding={!headerForm && adding?.category === category}
              canAdd={!adding}
              onAdd={() => setAdding({ category, inGroup: true })}
              onDone={() => setAdding(null)}
            />
          ))}
        </div>

        <Screenshots projectId={projectId} images={images} />
      </div>
    </Panel>
  );
}

function CategoryGroup({
  projectId,
  category,
  accounts,
  categories,
  shared,
  flat,
  adding,
  canAdd,
  onAdd,
  onDone,
}: {
  projectId: string;
  category: string | null;
  accounts: ProjectTestAccount[];
  categories: string[];
  shared: SharedPasswords;
  /** No categories exist: render rows only, no header. */
  flat: boolean;
  adding: boolean;
  canAdd: boolean;
  onAdd: () => void;
  onDone: () => void;
}) {
  const [renaming, setRenaming] = useState(false);
  const [settingPassword, setSettingPassword] = useState(false);
  const name = category ?? "Other";
  const sharedPassword = category ? (shared[category] ?? null) : null;
  const revealOnHover =
    "opacity-0 group-hover/cat:opacity-100 focus-visible:opacity-100 touch:opacity-100";

  return (
    <section aria-label={flat ? undefined : name}>
      {!flat &&
        (renaming ? (
          <RenameCategory
            projectId={projectId}
            category={category}
            onDone={() => setRenaming(false)}
          />
        ) : (
          <div className="group/cat mb-1 flex items-center gap-2">
            <h3 className="min-w-0 wrap-break-word text-xs font-semibold uppercase tracking-wide text-muted">
              {name}
            </h3>
            <span className="font-mono text-[calc(11px*var(--text-scale,1))] tabular-nums text-faint">
              {accounts.length}
            </span>
            <button
              type="button"
              onClick={() => setRenaming(true)}
              aria-label={category ? `Rename ${category}` : "Name this group"}
              className={cn(
                "chrome pressable inline-flex items-center justify-center text-faint transition-colors hover:text-ink",
                "touch:-my-2.5 touch:size-11",
                revealOnHover
              )}
            >
              <Pencil className="size-3" aria-hidden />
            </button>
            {/* Only a named category can carry a shared password, and once it
                has one it's shown on its own line below with its own edit. */}
            {category && !sharedPassword && !settingPassword && (
              <button
                type="button"
                onClick={() => setSettingPassword(true)}
                className={cn(
                  "chrome pressable inline-flex items-center gap-1 text-xs text-faint transition-colors hover:text-ink touch:min-h-11",
                  revealOnHover
                )}
              >
                <KeyRound className="size-3" aria-hidden />
                Shared password
              </button>
            )}
            {canAdd && (
              <button
                type="button"
                onClick={onAdd}
                className="chrome pressable ms-auto inline-flex items-center gap-1 text-xs text-faint transition-colors hover:text-ink touch:min-h-11"
              >
                <Plus className="size-3" aria-hidden />
                Add{category ? ` to ${category}` : ""}
              </button>
            )}
          </div>
        ))}

      {category &&
        !flat &&
        (settingPassword ? (
          <SharedPasswordForm
            projectId={projectId}
            category={category}
            current={sharedPassword}
            onDone={() => setSettingPassword(false)}
          />
        ) : (
          sharedPassword && (
            <div className="mb-1 flex items-center gap-1.5 text-xs text-faint">
              <KeyRound className="size-3 shrink-0" aria-hidden />
              <span>Shared password</span>
              <CopyLine value={sharedPassword} label="shared password" mono inline />
              <button
                type="button"
                onClick={() => setSettingPassword(true)}
                aria-label={`Change the shared password for ${category}`}
                className="chrome pressable inline-flex items-center justify-center text-faint transition-colors hover:text-ink touch:-my-2.5 touch:size-11"
              >
                <Pencil className="size-3" aria-hidden />
              </button>
            </div>
          )
        ))}

      {adding && (
        <AccountForm
          projectId={projectId}
          categories={categories}
          shared={shared}
          defaultCategory={category}
          onDone={onDone}
        />
      )}

      <ul className="divide-y divide-line">
        {accounts.map((a) => (
          <AccountRow
            key={a.id}
            account={a}
            projectId={projectId}
            categories={categories}
            shared={shared}
          />
        ))}
      </ul>
    </section>
  );
}

/** Set, change or clear a category's shared password, inline under its name. */
function SharedPasswordForm({
  projectId,
  category,
  current,
  onDone,
}: {
  projectId: string;
  category: string;
  current: string | null;
  onDone: () => void;
}) {
  const router = useRouter();
  const { pending, run } = useAction();
  const ref = useDesktopFocus<HTMLInputElement>();

  return (
    <form
      className="mb-2 flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const value = String(new FormData(e.currentTarget).get("password") ?? "");
        run(() => setTestAccountCategoryPassword(projectId, category, value), {
          success: value.trim() ? "Shared password saved." : "Shared password cleared.",
          onSuccess: () => {
            onDone();
            router.refresh();
          },
        });
      }}
    >
      <Input
        ref={ref}
        name="password"
        defaultValue={current ?? ""}
        placeholder={`Shared password for ${category}`}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        className="h-8 max-w-64 font-mono"
      />
      <Button type="button" variant="ghost" size="sm" onClick={onDone}>
        Cancel
      </Button>
      <Button type="submit" variant="primary" size="sm" disabled={pending}>
        Save
      </Button>
      <p className="w-full text-xs text-faint">
        Accounts here with no password of their own use this one.
        {current && " Clearing it leaves them with none."}
      </p>
    </form>
  );
}

/** Inline rename for a group. Its own component so it focuses when it opens. */
function RenameCategory({
  projectId,
  category,
  onDone,
}: {
  projectId: string;
  category: string | null;
  onDone: () => void;
}) {
  const router = useRouter();
  const { pending, run } = useAction();
  const ref = useDesktopFocus<HTMLInputElement>();

  return (
    <form
      className="mb-1 flex items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const to = String(new FormData(e.currentTarget).get("to") ?? "");
        run(() => renameTestAccountCategory(projectId, category, to), {
          success: to.trim() ? "Category renamed." : "Category removed.",
          onSuccess: () => {
            onDone();
            router.refresh();
          },
        });
      }}
    >
      <Input
        ref={ref}
        name="to"
        defaultValue={category ?? ""}
        placeholder={category ? "Empty = no category" : "Category name"}
        maxLength={60}
        className="h-8 max-w-64"
      />
      <Button type="button" variant="ghost" size="sm" onClick={onDone}>
        Cancel
      </Button>
      <Button type="submit" variant="primary" size="sm" disabled={pending}>
        Save
      </Button>
    </form>
  );
}

/**
 * Pick an existing category or make one up on the spot. Submits as a hidden
 * `category` field: the chosen name, the typed new one, or "" for none. The
 * server snaps a typed name onto an existing one that differs only in case.
 */
function CategoryPicker({
  categories,
  defaultValue,
  onChange,
}: {
  categories: string[];
  defaultValue: string | null;
  /** The category the form will submit ("" = none), on every change. */
  onChange: (value: string) => void;
}) {
  const [selected, setSelected] = useState<string | null>(defaultValue);
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState("");
  const value = creating ? draft : (selected ?? "");

  function pick(next: string | null) {
    setCreating(false);
    setSelected(next);
    onChange(next ?? "");
  }

  const chip = (active: boolean) =>
    cn(
      "chrome pressable rounded-full border px-2.5 py-1 text-xs transition-colors duration-150 touch:min-h-9 touch:px-3.5",
      active
        ? "border-line-strong bg-raised text-ink"
        : "border-line text-faint hover:text-muted"
    );

  return (
    <div>
      <input type="hidden" name="category" value={value} />
      <div role="group" aria-label="Category" className="flex flex-wrap items-center gap-1.5">
        <span className="me-0.5 text-xs text-faint">Category</span>
        <button
          type="button"
          aria-pressed={!creating && selected === null}
          onClick={() => pick(null)}
          className={chip(!creating && selected === null)}
        >
          None
        </button>
        {categories.map((c) => (
          <button
            key={c}
            type="button"
            aria-pressed={!creating && selected === c}
            onClick={() => pick(c)}
            className={chip(!creating && selected === c)}
          >
            {c}
          </button>
        ))}
        <button
          type="button"
          aria-pressed={creating}
          onClick={() => {
            setCreating(true);
            onChange(draft);
          }}
          className={cn(chip(creating), "inline-flex items-center gap-1")}
        >
          <Plus className="size-3" aria-hidden />
          New
        </button>
      </div>
      {creating && (
        <Input
          autoFocus
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            onChange(e.target.value);
          }}
          placeholder="New category (e.g. Admin accounts, Customers)"
          maxLength={60}
          className="mt-2"
        />
      )}
    </div>
  );
}

function AccountForm({
  projectId,
  categories,
  shared,
  defaultCategory,
  account,
  onDone,
}: {
  projectId: string;
  categories: string[];
  shared: SharedPasswords;
  defaultCategory: string | null;
  /** Present when editing; absent when adding. */
  account?: ProjectTestAccount;
  onDone: () => void;
}) {
  const router = useRouter();
  const { pending, run } = useAction();
  const firstRef = useDesktopFocus<HTMLInputElement>();
  const [category, setCategory] = useState(
    (account ? account.category : defaultCategory) ?? ""
  );
  const [password, setPassword] = useState(account?.password ?? "");
  const [share, setShare] = useState(true);
  const categoryPassword = sharedFor(shared, category);
  // Offer to make the typed password the category's, the first time a
  // category gets one. That's what makes "new category on the spot" work: the
  // first account sets the password and the rest just leave it blank.
  const offerShare =
    !account && category.trim() !== "" && !categoryPassword && password.trim() !== "";
  const plain = {
    autoCapitalize: "none",
    autoCorrect: "off",
    spellCheck: false,
  } as const;

  return (
    <form
      className="mb-4 space-y-2 rounded-md border border-line bg-surface p-3"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        run(
          () =>
            account
              ? updateTestAccount(account.id, projectId, fd)
              : addTestAccount(projectId, fd),
          {
            success: account ? "Test account updated." : "Test account added.",
            onSuccess: () => {
              onDone();
              router.refresh();
            },
          }
        );
      }}
    >
      <CategoryPicker
        categories={categories}
        defaultValue={account ? account.category : defaultCategory}
        onChange={setCategory}
      />
      <div className="grid gap-2 sm:grid-cols-2">
        <Input
          ref={firstRef}
          name="username"
          placeholder="Email / username / phone"
          defaultValue={account?.username ?? ""}
          {...plain}
        />
        <Input
          name="password"
          placeholder={
            categoryPassword
              ? `Blank = shared password (${categoryPassword})`
              : "Password / OTP"
          }
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          {...plain}
        />
      </div>
      {offerShare && (
        <Checkbox
          name="share"
          size="sm"
          checked={share}
          onChange={(e) => setShare(e.currentTarget.checked)}
          label={`Make this the shared password for ${category.trim()}`}
          className="text-xs"
        />
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        <Input
          name="label"
          placeholder="Name (optional, e.g. Main admin)"
          maxLength={120}
          defaultValue={account?.label ?? ""}
        />
        <Input
          name="note"
          placeholder="Note (optional, e.g. staging only)"
          maxLength={1000}
          defaultValue={account?.note ?? ""}
        />
      </div>
      <div className="flex justify-end gap-2 pt-1">
        <Button type="button" variant="ghost" size="sm" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" size="sm" disabled={pending}>
          Save
        </Button>
      </div>
    </form>
  );
}

function AccountRow({
  account,
  projectId,
  categories,
  shared,
}: {
  account: ProjectTestAccount;
  projectId: string;
  categories: string[];
  shared: SharedPasswords;
}) {
  const router = useRouter();
  const { pending, run } = useAction();
  const [editing, setEditing] = useState(false);
  const title = account.label ?? account.username ?? "Test account";
  const inherited = account.password ? null : sharedFor(shared, account.category);
  const password = account.password ?? inherited;

  if (editing) {
    return (
      <li className="py-2.5">
        <AccountForm
          projectId={projectId}
          categories={categories}
          shared={shared}
          defaultCategory={account.category}
          account={account}
          onDone={() => setEditing(false)}
        />
      </li>
    );
  }

  const iconButton = cn(
    "chrome pressable inline-flex shrink-0 items-center justify-center text-faint transition-colors hover:text-ink",
    "touch:-my-2.5 touch:size-11 touch:rounded-md"
  );

  return (
    <li className="flex items-start gap-3 py-2.5">
      <div className="min-w-0 flex-1">
        {account.label && (
          <p className="wrap-break-word text-sm font-medium text-ink">{account.label}</p>
        )}
        {account.username && (
          <CopyLine value={account.username} label="login" />
        )}
        {password && (
          <CopyLine
            value={password}
            label="password"
            mono
            tag={inherited ? "shared" : undefined}
          />
        )}
        {account.note && (
          <p className="mt-0.5 wrap-break-word text-xs text-faint">{account.note}</p>
        )}
      </div>
      <button
        type="button"
        onClick={() => setEditing(true)}
        className={cn(iconButton, "mt-1")}
        aria-label={`Edit ${title}`}
      >
        <Pencil className="size-3.5" aria-hidden />
      </button>
      <ConfirmButton
        size="sm"
        confirmLabel="Delete?"
        sheetTitle={`Delete “${title}”?`}
        sheetMessage="The test account goes for everyone on the project. This can't be undone."
        disabled={pending}
        onConfirm={() =>
          run(() => deleteTestAccount(account.id, projectId), {
            success: "Test account deleted.",
            onSuccess: () => router.refresh(),
          })
        }
      >
        <Trash2 className="size-3.5" aria-hidden />
      </ConfirmButton>
    </li>
  );
}

/** One value with a copy button. Wraps on a phone, one line on desktop. */
function CopyLine({
  value,
  label,
  mono,
  tag,
  inline,
}: {
  value: string;
  label: string;
  mono?: boolean;
  /** Quiet note after the value, e.g. "shared". */
  tag?: string;
  /** Sit inside another line instead of being a line of its own. */
  inline?: boolean;
}) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);

  function copy() {
    navigator.clipboard?.writeText(value).then(
      () => {
        setCopied(true);
        toast.success("Copied.");
        setTimeout(() => setCopied(false), 1200);
      },
      () => toast.error("Couldn't copy.")
    );
  }

  const Wrapper = inline ? "span" : "p";

  return (
    <Wrapper
      className={cn(
        "flex min-w-0 items-center gap-1.5 text-[calc(13px*var(--text-scale,1))] text-muted",
        inline ? "inline-flex" : "mt-0.5",
        mono && "font-mono"
      )}
    >
      <span className="truncate max-md:whitespace-normal max-md:break-all">
        {value}
      </span>
      {tag && (
        <span className="shrink-0 font-sans text-[calc(11px*var(--text-scale,1))] text-faint">
          · {tag}
        </span>
      )}
      <button
        type="button"
        onClick={copy}
        className={cn(
          "chrome pressable inline-flex shrink-0 items-center justify-center text-faint transition-colors hover:text-ink",
          "touch:-my-2.5 touch:size-11 touch:rounded-md"
        )}
        aria-label={`Copy ${label}`}
      >
        {copied ? (
          <Check className="size-3.5 text-primary-dim" />
        ) : (
          <Copy className="size-3.5" />
        )}
      </button>
    </Wrapper>
  );
}

// ---------------------------------------------------------------------------
// Screenshots
// ---------------------------------------------------------------------------

type ImageView = ProjectTestAccountImage & { url: string; thumbUrl: string };

/** Natural size of a picked file, so a thumbnail can reserve its box. */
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
 * Screenshots of the account list. Bytes go browser → private bucket directly
 * and a server action writes the row; the same flow as debug task images
 * (see debug/task-images.tsx for the reasoning behind each step).
 */
function Screenshots({
  projectId,
  images,
}: {
  projectId: string;
  images: ProjectTestAccountImage[];
}) {
  const router = useRouter();
  const { success: toastSuccess, error: toastError } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [views, setViews] = useState<ImageView[]>([]);
  const [lightbox, setLightbox] = useState<ImageView | null>(null);
  // Hidden immediately on delete, before the refresh brings the new list.
  const [removed, setRemoved] = useState<string[]>([]);

  const shown = images.filter((i) => !removed.includes(i.id));
  const key = shown.map((i) => i.file_path).join("|");

  // Drop stale signed URLs during render so a deleted thumbnail never paints.
  const [seenKey, setSeenKey] = useState(key);
  if (seenKey !== key) {
    setSeenKey(key);
    setViews([]);
  }

  useEffect(() => {
    let cancelled = false;
    if (shown.length === 0) return;
    const supabase = createClient();
    const bucket = supabase.storage.from(TEST_ACCOUNTS_BUCKET);
    const paths = shown.map((i) => i.file_path);

    // The resize is baked into the token, so thumbnails are signed one by one
    // (the batch endpoint takes no transform). They run concurrently.
    Promise.all([
      bucket.createSignedUrls(paths, 60 * 60),
      Promise.all(
        paths.map((p) =>
          bucket.createSignedUrl(p, 60 * 60, { transform: THUMB_TRANSFORM })
        )
      ),
    ]).then(([full, thumbs]) => {
      if (cancelled || !full.data) return;
      setViews(
        shown
          .map((img, idx) => {
            const url = full.data?.[idx]?.signedUrl ?? "";
            return { ...img, url, thumbUrl: thumbs[idx]?.data?.signedUrl ?? url };
          })
          .filter((v) => v.url)
      );
    });
    return () => {
      cancelled = true;
    };
    // `key` is the content identity of `shown`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  async function upload(files: FileList | null) {
    if (!files || files.length === 0) return;
    const room = MAX_TEST_ACCOUNT_IMAGES - shown.length;
    if (room <= 0) {
      toastError(`A project can hold ${MAX_TEST_ACCOUNT_IMAGES} screenshots.`);
      return;
    }
    const picked = Array.from(files);
    if (picked.length > room) {
      toastError(
        `Only ${room} more screenshot${room === 1 ? "" : "s"} fit. The rest were skipped.`
      );
    }

    setBusy(true);
    const bucket = createClient().storage.from(TEST_ACCOUNTS_BUCKET);
    let added = 0;

    for (const file of picked.slice(0, room)) {
      if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
        toastError(`${file.name} isn't a PNG, JPEG, WebP or GIF.`);
        continue;
      }
      if (file.size > MAX_IMAGE_BYTES) {
        toastError(`${file.name} is over 5MB.`);
        continue;
      }

      const size = await measure(file);
      const ext = (file.name.split(".").pop() ?? "png")
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");
      const path = `${projectId}/${crypto.randomUUID()}.${ext || "png"}`;

      const { error } = await bucket.upload(path, file);
      if (error) {
        toastError(`Upload failed: ${error.message}`);
        continue;
      }

      const res = await addTestAccountImage({
        projectId,
        filePath: path,
        width: size?.width ?? null,
        height: size?.height ?? null,
      });
      if (res && !res.ok) {
        toastError(res.message);
        continue;
      }
      added++;
    }

    setBusy(false);
    if (fileRef.current) fileRef.current.value = "";
    if (added > 0) {
      toastSuccess(`Attached ${added} screenshot${added === 1 ? "" : "s"}.`);
      router.refresh();
    }
  }

  function remove(image: ProjectTestAccountImage) {
    setRemoved((r) => [...r, image.id]);
    deleteTestAccountImage(image.id, projectId).then((res) => {
      if (res && !res.ok) {
        setRemoved((r) => r.filter((id) => id !== image.id));
        toastError(res.message);
        return;
      }
      router.refresh();
    });
  }

  return (
    <div
      className="mt-3 border-t border-line pt-3"
      // Ctrl+V a screenshot straight in. Scoped to this block, not `document`,
      // so pasting text into any field elsewhere is untouched.
      onPaste={(e) => {
        const files = e.clipboardData?.files;
        if (!files || files.length === 0) return;
        e.preventDefault();
        upload(files);
      }}
    >
      {shown.length > 0 && (
        <p className="mb-2 text-xs font-medium text-muted">Screenshots</p>
      )}

      {views.length === 0 && shown.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-hidden>
          {shown.map((image) => (
            <li key={image.id}>
              <Skeleton
                className="h-24 border border-line"
                style={{
                  width:
                    image.width && image.height
                      ? `${Math.min(200, (image.width / image.height) * 96)}px`
                      : "140px",
                }}
              />
            </li>
          ))}
        </ul>
      )}

      {views.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {views.map((image) => (
            <li key={image.id} className="group relative">
              <button
                type="button"
                onClick={() => setLightbox(image)}
                className="chrome pressable block overflow-hidden rounded-md border border-line transition-colors duration-150 hover:border-line-strong"
                aria-label="View screenshot full size"
              >
                <Image
                  src={image.thumbUrl}
                  alt=""
                  width={image.width ?? 200}
                  height={image.height ?? 120}
                  unoptimized
                  className="h-24 w-auto max-w-50 object-cover"
                />
              </button>
              <ConfirmRemove onConfirm={() => remove(image)} />
            </li>
          ))}
        </ul>
      )}

      {shown.length < MAX_TEST_ACCOUNT_IMAGES && (
        <>
          <input
            ref={fileRef}
            type="file"
            form=""
            accept={ALLOWED_IMAGE_TYPES.join(",")}
            multiple
            className="hidden"
            onChange={(e) => upload(e.target.files)}
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => fileRef.current?.click()}
            className={cn(
              "chrome pressable inline-flex items-center gap-1.5 text-[calc(13px*var(--text-scale,1))] text-faint touch:min-h-11",
              shown.length > 0 && "mt-2",
              "transition-colors duration-150 hover:text-muted disabled:opacity-50"
            )}
          >
            {busy ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
            ) : (
              <ImagePlus className="size-3.5" aria-hidden />
            )}
            {busy ? "Uploading…" : "Attach screenshot"}
          </button>
          <span className="ms-2 text-[calc(11px*var(--text-scale,1))] text-faint touch:hidden">
            or paste one here
          </span>
        </>
      )}

      {lightbox && (
        <Lightbox
          url={lightbox.url}
          width={lightbox.width}
          height={lightbox.height}
          alt="Test accounts screenshot"
          onClose={() => setLightbox(null)}
        />
      )}
    </div>
  );
}

/**
 * The ✕ on a thumbnail. Two taps (✕ → "Delete?") because a screenshot is
 * shared with the whole team and there's no undo.
 */
function ConfirmRemove({ onConfirm }: { onConfirm: () => void }) {
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(t);
  }, [armed]);

  return (
    <button
      type="button"
      onClick={() => (armed ? onConfirm() : setArmed(true))}
      aria-label={armed ? "Confirm remove screenshot" : "Remove screenshot"}
      className={cn(
        "chrome pressable absolute -inset-e-1.5 -top-1.5 grid place-items-center rounded-full",
        "touch:after:absolute touch:after:-inset-2 touch:after:content-['']",
        "border border-line bg-surface transition-opacity duration-150",
        armed
          ? "h-5 px-2 text-[calc(11px*var(--text-scale,1))] text-danger opacity-100 touch:h-7"
          : "size-5 text-faint opacity-0 hover:text-danger group-hover:opacity-100 focus-visible:opacity-100 touch:size-7 touch:opacity-100"
      )}
    >
      {armed ? "Delete?" : <X className="size-3" aria-hidden />}
    </button>
  );
}
