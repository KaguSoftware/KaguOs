"use client";

import { Fragment, useId, useState } from "react";
import {
    Building2,
    ChevronDown,
    KeyRound,
    Loader2,
    Palette,
    Trash2,
} from "lucide-react";
import {
    deleteUser,
    setClientProjects,
    setUserPassword,
    setUserRole,
    updateAccess,
    type AccessMap,
} from "@/lib/actions/admin";
import { Button, ConfirmButton } from "@/components/ui/button";
import { ConfirmSheet, Sheet } from "@/components/ui/sheet";
import { ListCell, ListGroup } from "@/components/ui/list-cell";
import { Segmented } from "@/components/ui/segmented";
import { Field } from "@/components/ui/field";
import { haptic } from "@/lib/native-bridge";
import { Badge } from "@/components/ui/badge";
import { accentForSection, accentVar } from "@/lib/section-accent";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { AdminColorPicker, colorName } from "@/components/account/color-form";
import { useAction } from "@/lib/use-action";
import { defaultColorKey, memberColorCss } from "@/lib/colors";
import {
    PROFILE_KINDS,
    PROFILE_KIND_LABELS,
    SECTIONS,
    SECTION_LABELS,
    type ProfileKind,
    type Section,
} from "@/lib/types";
import type { SectionAccess } from "@/lib/data/session";
import { buttonClasses, cn, formatRelative } from "@/lib/utils";

/** One project a client account can be pointed at. */
export type AdminProject = {
    id: string;
    name: string;
    client: string | null;
    status: string;
};

export type AdminUser = {
    id: string;
    email: string;
    full_name: string | null;
    /** Team member or client — the app's role axis (0062, 0072). */
    kind: ProfileKind;
    is_admin: boolean;
    color: string | null;
    /** section -> tier. A missing key means no access to that section at all. */
    access: AccessMap;
    /** Projects shared with this account. Meaningful only while kind is 'client'. */
    projectIds: string[];
    last_seen_at: string | null;
};

const CLIENT_ROLE_NOTE =
    "A client sees only the projects shared with them and their own input pack. No sections, no team chat, no roster. The database enforces this, not just this screen.";
const MEMBER_ROLE_NOTE =
    "A team member belongs to sections. Switching them to a client removes every section they hold.";
const CLIENT_PROJECTS_NOTE =
    "They\u2019ll see the project\u2019s name and its input pack, never the repo, the notes, the board, or anyone else\u2019s project.";
const DELETE_MESSAGE =
    "They lose access to KaguOs and their account is removed. This can\u2019t be undone.";

function deleteTitle(user: AdminUser) {
    return `Delete \u201c${user.full_name || user.email}\u201d?`;
}

function shortLabel(section: Section) {
    return SECTION_LABELS[section].replace("Kagu ", "");
}

/** "Last seen" line. Within ~5 min counts as online (the bump throttle window). */
function LastSeen({ at }: { at: string | null }) {
    if (!at) return <p className="text-xs text-faint">Never signed in</p>;
    const online = new Date().getTime() - Date.parse(at) < 6 * 60 * 1000;
    return (
        <p className="flex items-center gap-1.5 text-xs text-faint">
            <span
                aria-hidden
                className={cn(
                    "size-1.5 rounded-full",
                    online ? "bg-primary" : "bg-line-strong"
                )}
            />
            {online ? "Online now" : `Seen ${formatRelative(at)}`}
        </p>
    );
}

export function UserRow({
    user,
    isSelf,
    projects,
}: {
    user: AdminUser;
    isSelf: boolean;
    projects: AdminProject[];
}) {
    const { pending: busy, run } = useAction();
    const [open, setOpen] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const [showColor, setShowColor] = useState(false);
    const [newPassword, setNewPassword] = useState("");
    const [sheetOpen, setSheetOpen] = useState(false);
    const [confirmingRole, setConfirmingRole] = useState(false);

    const isClientAccount = user.kind === "client";
    const granted = SECTIONS.filter((s) => user.access[s]);
    const shared = projects.filter((p) => user.projectIds.includes(p.id));

    /** Switching takes grants away for good, so both controls only ask. */
    const otherRole: ProfileKind = isClientAccount ? "member" : "client";
    function askRole(kind: ProfileKind) {
        if (kind !== user.kind) setConfirmingRole(true);
    }

    function apply(access: AccessMap, isAdmin: boolean) {
        run(() => updateAccess(user.id, access, isAdmin));
    }

    /**
     * Set one section to a tier, or remove it entirely with null. Every section is
     * independent — no implied grants, nothing that refuses to come off. Work used
     * to force Learn and Debug on; 0051 removed that rule.
     */
    function setSection(section: Section, tier: SectionAccess | null) {
        const next: AccessMap = { ...user.access };
        if (tier === null) delete next[section];
        else next[section] = tier;
        apply(next, user.is_admin);
    }

    /** Share a project with this client, or stop sharing it. */
    function toggleProject(projectId: string) {
        const next = user.projectIds.includes(projectId)
            ? user.projectIds.filter((id) => id !== projectId)
            : [...user.projectIds, projectId];
        run(() => setClientProjects(user.id, next));
    }

    /* What this account can reach, compact. A client's answer is a list of
       projects, not a list of sections: same slot, different question,
       because that IS the difference between the two roles. Shown beside the
       name on desktop, and as the cell's second line on a phone. */
    const summary = (
        <>
            {isClientAccount
                                ? shared.length > 0
                                    ? shared.map((p) => p.name).join(" · ")
                                    : "No projects shared"
                                : granted.length > 0
                                ? granted.map((s, i) => {
                                      // Colour per section, so the access line is read
                                      // by hue instead of parsed word by word — this is
                                      // the same list on every row of the table, and
                                      // the DIFFERENCES between rows are the content.
                                      const accent = accentForSection(s);
                                      return (
                                          <Fragment key={s}>
                                              {i > 0 && " · "}
                                              <span
                                                  style={
                                                      accent
                                                          ? { color: accentVar(accent) }
                                                          : undefined
                                                  }
                                              >
                                                  {shortLabel(s)}
                                                  {user.access[s] === "read" && " (view)"}
                                              </span>
                                          </Fragment>
                                      );
                                  })
                                : "No sections"}
        </>
    );

    return (
        <div className="border-b border-line last:border-b-0">
            {/* Phone: one cell per person (who, and what they can reach) that
                opens everything editable in a full-height sheet. */}
            <ListCell
                className="md:hidden"
                leading={
                    <span
                        aria-hidden
                        className="size-2.5 shrink-0 rounded-full"
                        style={{
                            backgroundColor: memberColorCss(user.id, user.color),
                        }}
                    />
                }
                title={
                    <>
                        {user.full_name || user.email}
                        {isSelf && <span className="text-faint"> (you)</span>}
                    </>
                }
                subtitle={
                    <span className="line-clamp-2">
                        {user.is_admin && "Admin · "}
                        {summary}
                    </span>
                }
                trailing={
                    busy ? (
                        <Loader2 className="size-4 animate-spin text-faint" aria-hidden />
                    ) : undefined
                }
                chevron
                onClick={() => setSheetOpen(true)}
            />
            <UserSheet
                open={sheetOpen}
                onClose={() => setSheetOpen(false)}
                user={user}
                isSelf={isSelf}
                projects={projects}
                busy={busy}
                run={run}
                askRole={askRole}
                setSection={setSection}
                toggleProject={toggleProject}
                apply={apply}
            />
            <ConfirmSheet
                open={confirmingRole}
                onClose={() => setConfirmingRole(false)}
                title={`Make ${user.full_name || user.email} a ${PROFILE_KIND_LABELS[otherRole].toLowerCase()}?`}
                message={
                    otherRole === "client"
                        ? "Their sections, admin access and any finance access are removed. Switching back does not restore them."
                        : "Their shared projects are removed. Switching back does not restore them."
                }
                confirmLabel={`Make ${PROFILE_KIND_LABELS[otherRole].toLowerCase()}`}
                destructive
                onConfirm={() =>
                    run(() => setUserRole(user.id, otherRole), {
                        success:
                            otherRole === "client"
                                ? "Now a client. Pick their projects."
                                : "Now a team member.",
                    })
                }
            />

            {/* Desktop. Collapsed summary: identity, access at a glance, one way in */}
            <div className="flex items-center gap-3 px-4 py-2.5 max-md:hidden">
                <span
                    aria-hidden
                    className="size-2 shrink-0 rounded-full"
                    style={{
                        backgroundColor: memberColorCss(user.id, user.color),
                    }}
                />
                <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 truncate text-sm font-medium text-ink">
                        {user.full_name || user.email}
                        {isSelf && (
                            <span className="text-xs font-normal text-faint">
                                (you)
                            </span>
                        )}
                        {user.is_admin && <Badge tone="green">admin</Badge>}
                        {isClientAccount && <Badge tone="info">client</Badge>}
                    </p>
                    <p className="truncate text-[calc(13px*var(--text-scale,1))] text-faint">
                        {user.email}
                    </p>
                    <LastSeen at={user.last_seen_at} />
                </div>

                <p className="max-w-[45%] truncate text-[calc(13px*var(--text-scale,1))] text-muted">
                    {summary}
                </p>

                {busy && (
                    <Loader2
                        className="size-3.5 shrink-0 animate-spin text-faint"
                        aria-hidden
                    />
                )}
                <button
                    type="button"
                    onClick={() => setOpen((v) => !v)}
                    aria-expanded={open}
                    className="chrome pressable inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[calc(13px*var(--text-scale,1))] text-muted transition-colors duration-150 hover:bg-raised hover:text-ink touch:min-h-11 touch:px-3"
                >
                    Manage
                    <ChevronDown
                        className={cn(
                            "size-3.5 transition-transform duration-150",
                            open && "rotate-180"
                        )}
                        aria-hidden
                    />
                </button>
            </div>

            {/* Expanded: everything editable lives here, out of the default view */}
            {open && (
                <div className="space-y-4 border-t border-line bg-surface/60 px-4 py-3.5 max-md:hidden">
                    {/* ---- Role. Above everything else, because it decides what the rest
              of this panel even means: a client holds no sections and a member
              holds no project assignments, and the database refuses both the
              other way round. */}
                    <div>
                        <p className="mb-2 text-xs font-medium text-faint">
                            Role
                        </p>
                        <div
                            role="group"
                            aria-label="Account role"
                            className="flex w-fit overflow-hidden rounded-md border border-line"
                        >
                            {PROFILE_KINDS.map((kind) => (
                                <button
                                    key={kind}
                                    type="button"
                                    aria-pressed={user.kind === kind}
                                    // Turning your own account into a client would remove the
                                    // page you are standing on, with no screen left to undo it.
                                    disabled={
                                        busy || (isSelf && kind === "client")
                                    }
                                    onClick={() => askRole(kind)}
                                    className={cn(
                                        "chrome pressable px-3 py-1 text-[calc(13px*var(--text-scale,1))] transition-colors duration-150 disabled:opacity-50 touch:min-h-11 touch:px-5",
                                        user.kind === kind
                                            ? "bg-raised text-ink"
                                            : "text-faint hover:text-muted"
                                    )}
                                >
                                    {PROFILE_KIND_LABELS[kind]}
                                </button>
                            ))}
                        </div>
                        <p className="mt-1.5 max-w-[70ch] text-[calc(12px*var(--text-scale,1))] text-faint">
                            {isClientAccount
                                ? CLIENT_ROLE_NOTE
                                : MEMBER_ROLE_NOTE}
                        </p>
                    </div>

                    {isClientAccount ? (
                        /* ---- Client: which projects. The exact counterpart of the
                sections grid below — same shape, same immediacy, different
                question. */
                        <div>
                            <p className="mb-2 text-xs font-medium text-faint">
                                Projects shared with them
                            </p>
                            {projects.length === 0 ? (
                                <p className="text-[calc(13px*var(--text-scale,1))] text-faint">
                                    No projects exist yet. Create one in Work
                                    first.
                                </p>
                            ) : (
                                <div className="grid gap-1.5 sm:grid-cols-2">
                                    {projects.map((project) => (
                                        <Checkbox
                                            key={project.id}
                                            size="sm"
                                            className="min-w-0 text-[calc(13px*var(--text-scale,1))]"
                                            label={
                                                <span className="min-w-0">
                                                    <span className="text-ink">
                                                        {project.name}
                                                    </span>
                                                    {project.client && (
                                                        <span className="text-faint">
                                                            {" "}
                                                            · {project.client}
                                                        </span>
                                                    )}
                                                </span>
                                            }
                                            checked={user.projectIds.includes(
                                                project.id
                                            )}
                                            onChange={() =>
                                                toggleProject(project.id)
                                            }
                                            disabled={busy}
                                        />
                                    ))}
                                </div>
                            )}
                            <p className="mt-2 flex items-start gap-1.5 text-[calc(12px*var(--text-scale,1))] text-faint">
                                <Building2
                                    className="mt-0.5 size-3.5 shrink-0"
                                    aria-hidden
                                />
                                {CLIENT_PROJECTS_NOTE}
                            </p>
                        </div>
                    ) : (
                        <div>
                            <p className="mb-2 text-xs font-medium text-faint">
                                Access
                            </p>
                            {/* Two decisions per section, kept visually separate: the
                  checkbox says WHETHER, the segmented control says HOW MUCH. A
                  tri-state checkbox would collapse them into one control with a
                  state nobody can name. View/Edit only appears once the section
                  is on — there is no tier for access you don't have. */}
                            <div className="grid gap-1.5 sm:grid-cols-2">
                                {SECTIONS.map((section) => {
                                    const tier = user.access[section];
                                    return (
                                        <div
                                            key={section}
                                            className="flex items-center gap-2 touch:min-h-11"
                                        >
                                            {/* The section's colour, so a row
                          is found by hue before it's read. Dimmed when the
                          access is off — the dot tracks the switch, not just
                          the label. `status` has no colour (it's a gate, not a
                          place), so it keeps the neutral dot. */}
                                            <span
                                                aria-hidden
                                                className="size-1.5 shrink-0 rounded-full bg-line-strong transition-opacity duration-150"
                                                style={(() => {
                                                    const a =
                                                        accentForSection(section);
                                                    return a
                                                        ? {
                                                              backgroundColor:
                                                                  accentVar(a),
                                                              opacity: tier
                                                                  ? 1
                                                                  : 0.3,
                                                          }
                                                        : { opacity: tier ? 1 : 0.3 };
                                                })()}
                                            />
                                            <Checkbox
                                                size="sm"
                                                className="min-w-0 flex-1 text-[calc(13px*var(--text-scale,1))]"
                                                label={shortLabel(section)}
                                                checked={Boolean(tier)}
                                                onChange={() =>
                                                    setSection(
                                                        section,
                                                        tier ? null : "write"
                                                    )
                                                }
                                                disabled={busy}
                                            />
                                            {tier && (
                                                <div
                                                    role="group"
                                                    aria-label={`${shortLabel(
                                                        section
                                                    )} access level`}
                                                    className="flex shrink-0 overflow-hidden rounded-md border border-line"
                                                >
                                                    {(
                                                        [
                                                            "read",
                                                            "write",
                                                        ] as const
                                                    ).map((level) => (
                                                        <button
                                                            key={level}
                                                            type="button"
                                                            aria-pressed={
                                                                tier === level
                                                            }
                                                            disabled={busy}
                                                            onClick={() => {
                                                                if (tier === level) return;
                                                                haptic("light");
                                                                setSection(
                                                                    section,
                                                                    level
                                                                );
                                                            }}
                                                            className={cn(
                                                                "chrome pressable px-2 py-0.5 text-[calc(11px*var(--text-scale,1))] transition-colors duration-150 disabled:opacity-50 touch:min-h-11 touch:px-4 touch:text-sm",
                                                                tier === level
                                                                    ? "bg-raised text-ink"
                                                                    : "text-faint hover:text-muted"
                                                            )}
                                                        >
                                                            {level === "read"
                                                                ? "View"
                                                                : "Edit"}
                                                        </button>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                            <div className="mt-2.5 border-t border-line pt-2.5">
                                <Checkbox
                                    size="sm"
                                    className="text-[calc(13px*var(--text-scale,1))]"
                                    label="Admin: full write access everywhere, plus this page"
                                    checked={user.is_admin}
                                    onChange={() =>
                                        apply(user.access, !user.is_admin)
                                    }
                                    disabled={busy || isSelf}
                                />
                            </div>
                        </div>
                    )}

                    {/* Desktop (and a tablet, at md+): the three actions as
                        buttons, each 44px on touch; Delete's ConfirmButton
                        turns into a confirm sheet there by itself. */}
                    <div className="flex flex-wrap items-center gap-2">
                        <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                                setShowColor((v) => !v);
                                setShowPassword(false);
                            }}
                        >
                            <Palette className="size-3.5" aria-hidden />
                            Color
                        </Button>
                        <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                                setShowPassword((v) => !v);
                                setShowColor(false);
                            }}
                        >
                            <KeyRound className="size-3.5" aria-hidden />
                            Password
                        </Button>
                        {!isSelf && (
                            <ConfirmButton
                                size="sm"
                                confirmLabel="Really delete?"
                                sheetTitle={deleteTitle(user)}
                                sheetMessage={DELETE_MESSAGE}
                                onConfirm={() =>
                                    run(() => deleteUser(user.id), {
                                        success: "User deleted.",
                                    })
                                }
                            >
                                <Trash2 className="size-3.5" aria-hidden />
                                Delete
                            </ConfirmButton>
                        )}
                    </div>

                    {showColor && (
                        <AdminColorPicker
                            userId={user.id}
                            current={user.color}
                        />
                    )}

                    {showPassword && (
                        <form
                            className="flex max-w-md items-center gap-2"
                            onSubmit={(event) => {
                                event.preventDefault();
                                run(
                                    () => setUserPassword(user.id, newPassword),
                                    {
                                        success: "Password set.",
                                        onSuccess: () => {
                                            setNewPassword("");
                                            setShowPassword(false);
                                        },
                                    }
                                );
                            }}
                        >
                            <Input
                                type="text"
                                value={newPassword}
                                onChange={(event) =>
                                    setNewPassword(event.target.value)
                                }
                                minLength={8}
                                required
                                placeholder="New temp password (min 8 chars)"
                                className="h-8 text-[calc(13px*var(--text-scale,1))] touch:h-11 touch:text-base"
                            />
                            <Button
                                type="submit"
                                variant="primary"
                                size="sm"
                                disabled={busy}
                            >
                                Set
                            </Button>
                        </form>
                    )}
                </div>
            )}
        </div>
    );
}

/**
 * The phone's editor for one person, a full-height sheet: who they are, their
 * role, what they can reach (sections with View/Edit, or a client's shared
 * projects), then Color, Password and Delete as cells. Every change applies as
 * it's made, exactly like the desktop row, so there is no Save, only Done.
 *
 * Role and View/Edit use the shared Segmented here; the desktop row keeps its
 * own groups because Segmented's active weight and padding differ from them.
 * Color and Password open their own sheets on top; Delete asks first.
 */
function UserSheet({
    open,
    onClose,
    user,
    isSelf,
    projects,
    busy,
    run,
    askRole,
    setSection,
    toggleProject,
    apply,
}: {
    open: boolean;
    onClose: () => void;
    user: AdminUser;
    isSelf: boolean;
    projects: AdminProject[];
    busy: boolean;
    run: ReturnType<typeof useAction>["run"];
    askRole: (kind: ProfileKind) => void;
    setSection: (section: Section, tier: SectionAccess | null) => void;
    toggleProject: (projectId: string) => void;
    apply: (access: AccessMap, isAdmin: boolean) => void;
}) {
    const [colorOpen, setColorOpen] = useState(false);
    const [passwordOpen, setPasswordOpen] = useState(false);
    const [confirmingDelete, setConfirmingDelete] = useState(false);
    const [newPassword, setNewPassword] = useState("");
    const passwordFormId = useId();
    const passwordFieldId = useId();
    const isClientAccount = user.kind === "client";
    const name = user.full_name || user.email;
    const rowClass = "flex min-h-11 items-center gap-3 px-4 py-1";
    const checkboxClass =
        "min-w-0 flex-1 text-[calc(16px*var(--text-scale,1))] text-ink";

    return (
        <>
            <Sheet
                open={open}
                onClose={onClose}
                title={name}
                size="full"
                footer={
                    <button
                        type="button"
                        onClick={onClose}
                        className={buttonClasses("outline", "md", "w-full text-base")}
                    >
                        Done
                    </button>
                }
            >
                <div className="space-y-6 pb-2">
                    <div className="space-y-1">
                        <p className="break-all text-[calc(13px*var(--text-scale,1))] text-muted">
                            {user.email}
                        </p>
                        <div className="flex flex-wrap items-center gap-2">
                            {user.is_admin && <Badge tone="green">admin</Badge>}
                            {isClientAccount && <Badge tone="info">client</Badge>}
                            <LastSeen at={user.last_seen_at} />
                        </div>
                    </div>

                    {/* Role first: it decides what the rest even means. Your own
                        account can't become a client (it would remove the page
                        you are on), and a member's only other option is client,
                        so for you the whole control is off. */}
                    <section>
                        <h3 className="chrome px-4 pb-1.5 text-xs font-medium uppercase tracking-wide text-faint">
                            Role
                        </h3>
                        <Segmented
                            label="Account role"
                            options={PROFILE_KINDS.map((kind) => ({
                                key: kind,
                                label: PROFILE_KIND_LABELS[kind],
                            }))}
                            value={user.kind}
                            disabled={busy || isSelf}
                            onChange={askRole}
                            className="w-full [&>button]:flex-1"
                        />
                        <p className="px-4 pt-1.5 text-[calc(13px*var(--text-scale,1))] text-faint">
                            {isClientAccount ? CLIENT_ROLE_NOTE : MEMBER_ROLE_NOTE}
                        </p>
                    </section>

                    {isClientAccount ? (
                        <ListGroup
                            header="Projects shared with them"
                            footer={CLIENT_PROJECTS_NOTE}
                        >
                            {projects.length === 0 ? (
                                <p className="px-4 py-3 text-[calc(13px*var(--text-scale,1))] text-faint">
                                    No projects exist yet. Create one in Work first.
                                </p>
                            ) : (
                                projects.map((project) => (
                                    <div key={project.id} className={rowClass}>
                                        <Checkbox
                                            className={checkboxClass}
                                            label={
                                                <span className="min-w-0">
                                                    {project.name}
                                                    {project.client && (
                                                        <span className="text-faint">
                                                            {" "}
                                                            · {project.client}
                                                        </span>
                                                    )}
                                                </span>
                                            }
                                            checked={user.projectIds.includes(project.id)}
                                            onChange={() => toggleProject(project.id)}
                                            disabled={busy}
                                        />
                                    </div>
                                ))
                            )}
                        </ListGroup>
                    ) : (
                        <>
                            {/* The checkbox says WHETHER, the segmented control
                                HOW MUCH; View/Edit appears once the section is on. */}
                            <ListGroup header="Access">
                                {SECTIONS.map((section) => {
                                    const tier = user.access[section];
                                    const accent = accentForSection(section);
                                    return (
                                        <div key={section} className={rowClass}>
                                            <Checkbox
                                                className={checkboxClass}
                                                label={
                                                    <span className="flex min-w-0 items-center gap-2">
                                                        <span
                                                            aria-hidden
                                                            className="size-2 shrink-0 rounded-full bg-line-strong transition-opacity duration-150"
                                                            style={{
                                                                ...(accent
                                                                    ? { backgroundColor: accentVar(accent) }
                                                                    : {}),
                                                                opacity: tier ? 1 : 0.3,
                                                            }}
                                                        />
                                                        {shortLabel(section)}
                                                    </span>
                                                }
                                                checked={Boolean(tier)}
                                                onChange={() =>
                                                    setSection(section, tier ? null : "write")
                                                }
                                                disabled={busy}
                                            />
                                            {tier && (
                                                <Segmented
                                                    size="sm"
                                                    label={`${shortLabel(section)} access level`}
                                                    options={[
                                                        { key: "read", label: "View" },
                                                        { key: "write", label: "Edit" },
                                                    ]}
                                                    value={tier}
                                                    disabled={busy}
                                                    onChange={(level) => setSection(section, level)}
                                                />
                                            )}
                                        </div>
                                    );
                                })}
                            </ListGroup>
                            <ListGroup footer="Full write access everywhere, plus the Admin page.">
                                <div className={rowClass}>
                                    <Checkbox
                                        className={checkboxClass}
                                        label="Admin"
                                        checked={user.is_admin}
                                        onChange={() => apply(user.access, !user.is_admin)}
                                        disabled={busy || isSelf}
                                    />
                                </div>
                            </ListGroup>
                        </>
                    )}

                    <ListGroup>
                        <ListCell
                            title="Color"
                            leading={<Palette className="size-[18px]" aria-hidden />}
                            trailing={
                                <span className="flex items-center gap-2">
                                    <span
                                        aria-hidden
                                        className="size-3 shrink-0 rounded-full"
                                        style={{
                                            backgroundColor: memberColorCss(user.id, user.color),
                                        }}
                                    />
                                    {colorName(user.color ?? defaultColorKey(user.id))}
                                </span>
                            }
                            chevron
                            onClick={() => setColorOpen(true)}
                        />
                        <ListCell
                            title="Password"
                            leading={<KeyRound className="size-[18px]" aria-hidden />}
                            chevron
                            onClick={() => setPasswordOpen(true)}
                        />
                        {!isSelf && (
                            <ListCell
                                title="Delete user"
                                leading={<Trash2 className="size-[18px] text-danger" aria-hidden />}
                                destructive
                                onClick={() => setConfirmingDelete(true)}
                            />
                        )}
                    </ListGroup>
                </div>
            </Sheet>

            <Sheet
                open={colorOpen}
                onClose={() => setColorOpen(false)}
                title={`${name}\u2019s color`}
                footer={
                    <button
                        type="button"
                        onClick={() => setColorOpen(false)}
                        className={buttonClasses("primary", "md", "w-full text-base")}
                    >
                        Done
                    </button>
                }
            >
                <div className="pb-2">
                    <AdminColorPicker userId={user.id} current={user.color} />
                </div>
            </Sheet>

            <Sheet
                open={passwordOpen}
                onClose={() => {
                    setPasswordOpen(false);
                    setNewPassword("");
                }}
                title="Set a password"
                dismissible={!busy}
                footer={
                    <Button
                        type="submit"
                        form={passwordFormId}
                        variant="primary"
                        disabled={busy}
                        aria-busy={busy}
                        className="w-full text-base"
                    >
                        {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
                        Set password
                    </Button>
                }
            >
                <form
                    id={passwordFormId}
                    className="pb-2"
                    onSubmit={(event) => {
                        event.preventDefault();
                        run(() => setUserPassword(user.id, newPassword), {
                            success: "Password set.",
                            onSuccess: () => {
                                setNewPassword("");
                                setPasswordOpen(false);
                            },
                        });
                    }}
                >
                    <Field
                        label="New temporary password"
                        htmlFor={passwordFieldId}
                        hint="At least 8 characters. Share it with them privately."
                    >
                        <Input
                            id={passwordFieldId}
                            type="text"
                            autoComplete="off"
                            value={newPassword}
                            onChange={(event) => setNewPassword(event.target.value)}
                            minLength={8}
                            required
                        />
                    </Field>
                </form>
            </Sheet>

            <ConfirmSheet
                open={confirmingDelete}
                onClose={() => setConfirmingDelete(false)}
                title={deleteTitle(user)}
                message={DELETE_MESSAGE}
                confirmLabel="Delete"
                destructive
                onConfirm={() => {
                    // Close the editor first: on success the row, and this
                    // sheet with it, leaves the page.
                    onClose();
                    run(() => deleteUser(user.id), { success: "User deleted." });
                }}
            />
        </>
    );
}
