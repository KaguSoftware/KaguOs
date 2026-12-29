"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Check,
  ChevronsDownUp,
  ChevronsUpDown,
  FlaskConical,
  ListPlus,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import {
  ENV_LABEL,
  ENVIRONMENTS,
  isStale,
  STALE_DAYS,
  STATUS_LABEL,
} from "@/lib/testing";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { ListCell, ListGroup } from "@/components/ui/list-cell";
import { useIsTouch } from "@/lib/use-touch";
import { haptic } from "@/lib/native-bridge";
import { Segmented } from "@/components/ui/segmented";
import { Sheet } from "@/components/ui/sheet";
import { ADD_CHECKS_EVENT } from "@/components/testing/add-checks-action";
import { CaseRow } from "@/components/testing/case-row";
import type { CaseSummary, ProjectTally } from "@/components/testing/cases";
import {
  buildGroupTree,
  CaseList,
  countGroups,
  GroupSection,
  StatusBar,
  type TreeProps,
} from "@/components/testing/group-tree";
import { QuickAdd } from "@/components/testing/quick-add";
import { useCaseTexts } from "@/components/testing/use-case-detail";
import { useLiveCases } from "@/components/testing/use-live-cases";
import { ChecksSkeleton, ProgressSkeleton } from "@/components/skeletons/routes/testing";
import { unpackRows, type PackedRows } from "@/lib/pack-rows";
import { cn } from "@/lib/utils";
import type { MembersMap, TestEnvironment, TestStatus } from "@/lib/types";

type Filter = "all" | TestStatus | "stale";

const ENV_KEY = "kagu-testing-env";
/** Collapsed groups, as "<projectId>|<path>". Per person, like the env. */
const COLLAPSED_KEY = "kagu-testing-collapsed";
/**
 * Past this many checks a project's groups start FOLDED, so its tab opens on
 * a few headers instead of rendering thousands of rows. For those projects the
 * stored set is the groups someone opened, same "<projectId>|<path>" keys.
 */
const FOLD_FROM = 200;
const OPENED_KEY = "kagu-testing-opened";

export function TestingBoard({
  tallies,
  initialProjectId,
  packedCases,
  members,
  canEdit,
  canSeeDebug,
  meId,
  isAdmin,
  showcase,
}: {
  /** Every project, with its number of checks. */
  tallies: ProjectTally[];
  /** The project `packedCases` belongs to: the one in the address, or the first tab. */
  initialProjectId: string;
  /** Packed: this list is thousands of rows (see lib/pack-rows). */
  packedCases: PackedRows<CaseSummary>;
  members: MembersMap;
  canEdit: boolean;
  canSeeDebug: boolean;
  meId: string;
  isAdmin: boolean;
  /** Which world this board shows; realtime must match the page's query. */
  showcase: boolean;
}) {
  const initialCases = useMemo(() => unpackRows(packedCases), [packedCases]);
  const {
    cases,
    tallies: tabs,
    open: openProject,
    isReady,
    hasFailed,
    patch: patchCase,
    remove: removeCase,
  } = useLiveCases({ projectId: initialProjectId, initial: initialCases, tallies, showcase });
  const searchParams = useSearchParams();
  const touch = useIsTouch();

  // Where the add box is open: "" at the top, a group's path inside that
  // group, null closed.
  const [addAt, setAddAt] = useState<string | null>(null);
  const [projectId, setProjectId] = useState(initialProjectId);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  // The retest bell links to ?project= and may be clicked while the board is
  // already open, which changes the URL without remounting it. Adopted during
  // render, like the Debug board's `f`.
  const urlProject = searchParams.get("project") ?? "";
  const [seenUrlProject, setSeenUrlProject] = useState(urlProject);
  if (seenUrlProject !== urlProject) {
    setSeenUrlProject(urlProject);
    if (urlProject !== projectId && tallies.some((p) => p.id === urlProject)) {
      setProjectId(urlProject);
      setFilter("all");
      setQuery("");
      setAddAt(null);
    }
  }
  const searchRef = useRef<HTMLInputElement>(null);
  // "/" jumps to the search box, like the rest of the app's list pages.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      e.preventDefault();
      searchRef.current?.focus();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const addRef = useRef<HTMLDivElement>(null);
  // The phone nav bar's "+" (AddChecksAction, rendered by the page) can't
  // reach this state directly, so it sends a window event.
  useEffect(() => {
    function onAdd() {
      setAddAt((at) => (at === "" ? null : ""));
      requestAnimationFrame(() => addRef.current?.scrollIntoView({ block: "nearest" }));
    }
    window.addEventListener(ADD_CHECKS_EVENT, onAdd);
    return () => window.removeEventListener(ADD_CHECKS_EVENT, onAdd);
  }, []);
  // Phone: environment, status filter and expand/collapse live in one sheet.
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [opened, setOpened] = useState<Set<string>>(() => new Set());

  // Which environment one-click results are recorded against. Per person and
  // sticky, because whoever tests on staging tests on staging all afternoon.
  const [env, setEnv] = useState<TestEnvironment>("staging");
  // Restored after mount (the server has no storage to render from), in a
  // frame callback like work-filters' restore.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try {
        const saved = localStorage.getItem(ENV_KEY) as TestEnvironment | null;
        if (saved && ENVIRONMENTS.includes(saved)) setEnv(saved);
        const folded: unknown = JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? "[]");
        if (Array.isArray(folded)) {
          setCollapsed(new Set(folded.filter((k) => typeof k === "string")));
        }
        const unfolded: unknown = JSON.parse(localStorage.getItem(OPENED_KEY) ?? "[]");
        if (Array.isArray(unfolded)) {
          setOpened(new Set(unfolded.filter((k) => typeof k === "string")));
        }
      } catch {
        /* storage blocked — the default is fine */
      }
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  // "Stale" is measured from page load; a board open across midnight doesn't
  // need to re-judge itself.
  const [now] = useState(() => Date.now());
  function pickEnv(next: TestEnvironment) {
    setEnv(next);
    try {
      localStorage.setItem(ENV_KEY, next);
    } catch {
      /* ignore */
    }
  }

  function saveCollapsed(next: Set<string>) {
    setCollapsed(next);
    try {
      localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...next]));
    } catch {
      /* ignore */
    }
  }

  function saveOpened(next: Set<string>) {
    setOpened(next);
    try {
      localStorage.setItem(OPENED_KEY, JSON.stringify([...next]));
    } catch {
      /* ignore */
    }
  }

  function pickProject(id: string) {
    openProject(id);
    setProjectId(id);
    setFilter("all");
    setAddAt(null);
    // Shareable, and it's where the retest bell lands. replaceState, not a
    // router push: the board loads the rows itself.
    const url = new URL(window.location.href);
    url.searchParams.set("project", id);
    window.history.replaceState(null, "", url);
  }

  const projectCases = useMemo(
    () => cases.filter((c) => c.project_id === projectId),
    [cases, projectId]
  );

  const counts = useMemo(() => {
    const out: Record<TestStatus, number> & { stale: number } = {
      untested: 0,
      pass: 0,
      fail: 0,
      blocked: 0,
      retest: 0,
      stale: 0,
    };
    for (const c of projectCases) {
      out[c.status] += 1;
      if (isStale(c, now)) out.stale += 1;
    }
    return out;
  }, [projectCases, now]);

  // The list comes without the steps, so a search fetches them.
  const { texts, loading: textsLoading } = useCaseTexts(projectId, query.trim() !== "");

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return projectCases.filter((c) => {
      if (filter === "stale" ? !isStale(c, now) : filter !== "all" && c.status !== filter) {
        return false;
      }
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        c.area?.toLowerCase().includes(q) ||
        texts?.get(c.id)?.includes(q)
      );
    });
  }, [projectCases, filter, query, now, texts]);

  const tree = useMemo(() => buildGroupTree(visible), [visible]);
  const groupCounts = useMemo(() => countGroups(projectCases), [projectCases]);
  // Every group in the project, for the "move to" suggestions and collapse-all.
  const groupPaths = useMemo(() => [...groupCounts.keys()], [groupCounts]);

  const foldByDefault = projectCases.length > FOLD_FROM;
  function isFolded(path: string): boolean {
    const key = `${projectId}|${path}`;
    return foldByDefault ? !opened.has(key) : collapsed.has(key);
  }
  function setFolded(paths: string[], fold: boolean) {
    const next = new Set(foldByDefault ? opened : collapsed);
    for (const p of paths) {
      const key = `${projectId}|${p}`;
      // Folded-by-default projects store what's open; the rest, what's shut.
      if (fold === foldByDefault) next.delete(key);
      else next.add(key);
    }
    if (foldByDefault) saveOpened(next);
    else saveCollapsed(next);
  }

  // A filter or search is looking for something; folded groups would hide it.
  // Unless it still matches thousands (the "Untested" filter on a fresh list):
  // then the folds stay, and only groups holding a match are listed.
  const searching = filter !== "all" || query.trim() !== "";
  const showAll = searching && visible.length <= FOLD_FROM;
  const anyCollapsed = groupPaths.some(isFolded);

  function toggleAll() {
    setFolded(groupPaths, !anyCollapsed);
  }

  if (tallies.length === 0) {
    return (
      <EmptyState
        icon={FlaskConical}
        title="No projects yet"
        hint="A checklist belongs to a project. Once there's one in Work, its tab appears here."
      />
    );
  }

  const total = projectCases.length;
  const ready = isReady(projectId);
  const projectName = tabs.find((t) => t.id === projectId)?.name ?? "project";

  const treeProps: TreeProps = {
    projectId,
    counts: groupCounts,
    isOpen: (path) => showAll || !isFolded(path),
    onToggle: (path) => {
      if (showAll) return;
      setFolded([path], !isFolded(path));
    },
    addingAt: addAt,
    onAddHere: (path) => {
      setAddAt((at) => (at === path ? null : path));
      if (isFolded(path)) setFolded([path], false);
    },
    renderAdd: (path) => (
      <QuickAdd
        projectId={projectId}
        projectName={projectName}
        base={path}
        onClose={() => setAddAt(null)}
      />
    ),
    renderCase: (c) => (
      <CaseRow
        key={c.id}
        testCase={c}
        stale={isStale(c, now)}
        members={members}
        groups={groupPaths}
        meId={meId}
        env={env}
        canEdit={canEdit}
        canDelete={canEdit && (isAdmin || c.created_by === meId)}
        canSeeDebug={canSeeDebug}
        onPatch={patchCase}
        onRemove={removeCase}
      />
    ),
    groups: groupPaths,
    canEdit,
  };
  const filterLabel = filter === "all" ? null : filter === "stale" ? "Stale" : STATUS_LABEL[filter];
  const filterButtonText = canEdit
    ? [ENV_LABEL[env], filterLabel].filter(Boolean).join(" · ")
    : (filterLabel ?? "Filter");
  const filterSummary = `Filter. ${canEdit ? `Testing on ${ENV_LABEL[env]}. ` : ""}Showing ${filterLabel ?? "all checks"}.`;
  const filters: { key: Filter; label: string; count: number }[] = [
    { key: "all", label: "All", count: total },
    { key: "untested", label: STATUS_LABEL.untested, count: counts.untested },
    { key: "fail", label: STATUS_LABEL.fail, count: counts.fail },
    { key: "retest", label: STATUS_LABEL.retest, count: counts.retest },
    { key: "blocked", label: STATUS_LABEL.blocked, count: counts.blocked },
    { key: "pass", label: STATUS_LABEL.pass, count: counts.pass },
    { key: "stale", label: "Stale", count: counts.stale },
  ];

  return (
    <div className="space-y-4">
      {/* Project tabs — same rail as the Debug board. */}
      <div className="flex items-center border-b border-line">
        <div
          className="scrollbar-none flex min-w-0 flex-1 gap-1 overflow-x-auto overflow-y-hidden overscroll-x-contain [mask-image:linear-gradient(to_right,transparent,black_1.25rem,black_calc(100%-1.25rem),transparent)]"
          role="tablist"
          aria-label="Projects"
        >
          {tabs.map((tab) => {
            const active = tab.id === projectId;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => pickProject(tab.id)}
                // Resting on a tab starts its load, so the click finds it here.
                onPointerEnter={(e) => {
                  if (e.pointerType === "mouse") openProject(tab.id);
                }}
                className={cn(
                  "chrome pressable flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-sm transition-colors duration-150 touch:min-h-11",
                  // TabStrip can't carry these (user-written names keep
                  // their case, open counts ride along), so the rail stays
                  // hand-built. On a phone the selected tab is marked in the
                  // section's accent: hue marks place, green marks state.
                  active
                    ? "border-primary-dim font-medium text-ink max-md:[border-bottom-color:var(--section-accent,var(--primary-dim))]"
                    : "border-transparent text-muted hover:border-line-strong hover:text-ink"
                )}
              >
                <span className="max-w-56 truncate" title={tab.name}>{tab.name}</span>
                {tab.open > 0 && (
                  <span className="rounded-full bg-raised px-1.5 font-mono text-[calc(11px*var(--text-scale,1))] text-muted">
                    {tab.open}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Where this project stands, at a glance. */}
      {!ready ? (
        <ProgressSkeleton />
      ) : (
        <div className="rounded-lg border border-line bg-surface px-4 py-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <p className="text-sm text-ink">
              <span className="font-mono font-semibold">{counts.pass}</span>
              <span className="text-muted"> / {total} working</span>
              {total > 0 && (
                <span className="ml-2 font-mono text-[calc(12px*var(--text-scale,1))] text-faint">
                  {Math.round((counts.pass / total) * 100)}%
                </span>
              )}
            </p>
            <p aria-live="polite" className="text-[calc(12px*var(--text-scale,1))] text-muted">
              {counts.fail > 0 && <span className="text-danger">{counts.fail} broken · </span>}
              {counts.retest > 0 && <span className="text-info">{counts.retest} to retest · </span>}
              {counts.blocked > 0 && <span className="text-amber">{counts.blocked} blocked · </span>}
              {counts.untested} untested
              {counts.stale > 0 && (
                <span title={`Passed, but not checked in ${STALE_DAYS}+ days`}>
                  {" "}· {counts.stale} stale
                  <span className="hidden touch:inline"> (unchecked {STALE_DAYS}+ days)</span>
                </span>
              )}
            </p>
          </div>
          <StatusBar counts={counts} total={total} className="mt-2 h-1.5" />
        </div>
      )}

      {/* Toolbar: status filter · search · environment · add. Phone keeps
          only the search inline: the status filter, environment and
          expand/collapse move into a Filter sheet, and Add checks is the
          nav bar's "+". */}
      <div className="flex flex-wrap items-center gap-2">
        <div
          className="flex flex-wrap gap-1 max-md:hidden"
          role="group"
          aria-label="Filter by status"
        >
          {filters.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setFilter(f.key)}
              aria-pressed={filter === f.key}
              className={cn(
                "chrome pressable inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[calc(13px*var(--text-scale,1))] transition-colors duration-150 touch:min-h-11 touch:shrink-0",
                filter === f.key
                  ? "border-line-strong bg-raised text-ink"
                  : "border-transparent text-muted hover:text-ink"
              )}
            >
              {f.label}
              {f.key !== "all" && f.count > 0 && (
                <span className="font-mono text-[calc(11px*var(--text-scale,1))] text-faint">
                  {f.count}
                </span>
              )}
            </button>
          ))}
        </div>
        <div className="relative min-w-36 flex-1">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-faint"
            aria-hidden
          />
          <Input
            ref={searchRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                if (query) setQuery("");
                else e.currentTarget.blur();
              }
            }}
            placeholder={touch ? "Search checks" : "Search checks…  ( / )"}
            enterKeyHint="search"
            aria-label="Search checks"
            className="pl-8 pr-8"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                searchRef.current?.focus();
              }}
              aria-label="Clear search"
              className="pressable absolute right-1.5 top-1/2 grid size-5 -translate-y-1/2 place-items-center rounded text-faint touch:right-0 touch:size-11 transition-colors duration-150 hover:bg-raised hover:text-ink"
            >
              <X className="size-3.5" aria-hidden />
            </button>
          )}
        </div>
        <Button
          type="button"
          onClick={() => setFiltersOpen(true)}
          aria-haspopup="dialog"
          aria-expanded={filtersOpen}
          aria-label={filterSummary}
          className={cn(
            "max-w-[45%] md:hidden",
            filter !== "all" && "border-line-strong bg-raised text-ink"
          )}
        >
          <SlidersHorizontal className="size-4 shrink-0" aria-hidden />
          {/* Names what the sheet holds that the list can't show: the
              environment results go to, and the status filter if one is on. */}
          <span className="min-w-0 truncate">{filterButtonText}</span>
        </Button>
        {groupPaths.length > 0 && (
          <Button
            size="sm"
            variant="ghost"
            className="max-md:hidden"
            onClick={toggleAll}
            disabled={showAll}
            title={
              showAll
                ? "Groups stay open while filtering"
                : anyCollapsed
                  ? "Expand every group"
                  : "Collapse every group"
            }
          >
            {anyCollapsed ? (
              <ChevronsUpDown className="size-3.5" aria-hidden />
            ) : (
              <ChevronsDownUp className="size-3.5" aria-hidden />
            )}
            <span className="hidden sm:inline">{anyCollapsed ? "Expand" : "Collapse"}</span>
          </Button>
        )}
        {canEdit && (
          <div className="contents max-md:hidden">
            {/* A tablet can't read the segments' tooltips. */}
            <span className="hidden text-[calc(13px*var(--text-scale,1))] text-muted touch:inline">
              Testing on
            </span>
            <Segmented
              label="Testing on"
              size="sm"
              options={ENVIRONMENTS.map((e) => ({
                key: e,
                label: ENV_LABEL[e],
                title: `Record results as tested on ${ENV_LABEL[e].toLowerCase()}`,
              }))}
              value={env}
              onChange={pickEnv}
            />
            <Button
              size="sm"
              variant="primary"
              onClick={() => setAddAt((at) => (at === "" ? null : ""))}
            >
              <ListPlus className="size-3.5" aria-hidden />
              Add checks
            </Button>
          </div>
        )}
      </div>

      {addAt === "" && canEdit && (
        <div ref={addRef}>
          <QuickAdd
            projectId={projectId}
            projectName={projectName}
            base={null}
            onClose={() => setAddAt(null)}
          />
        </div>
      )}

      <Sheet
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        title="Filter"
        footer={
          <div className="flex gap-2">
            {filter !== "all" && (
              <Button type="button" onClick={() => setFilter("all")}>
                Show all
              </Button>
            )}
            <Button
              type="button"
              variant="primary"
              className="flex-1"
              onClick={() => setFiltersOpen(false)}
            >
              Done
            </Button>
          </div>
        }
      >
        <div className="space-y-5 pb-2">
          {canEdit && (
            <section>
              <h3 className="chrome px-4 pb-1.5 text-xs font-medium uppercase tracking-wide text-faint">
                Testing on
              </h3>
              <Segmented
                label="Testing on"
                options={ENVIRONMENTS.map((e) => ({ key: e, label: ENV_LABEL[e] }))}
                value={env}
                onChange={pickEnv}
                className="w-full [&>button]:flex-1"
              />
              <p className="px-4 pt-1.5 text-[calc(13px*var(--text-scale,1))] text-faint">
                Works, Broken and Blocked are recorded against this.
              </p>
            </section>
          )}
          <ListGroup header="Show">
            <div role="group" aria-label="Filter by status" className="divide-y divide-line">
              {filters.map((f) => {
                const selected = filter === f.key;
                return (
                  <ListCell
                    key={f.key}
                    title={f.key === "stale" ? `Stale (unchecked ${STALE_DAYS}+ days)` : f.label}
                    onClick={() => {
                      if (selected) return;
                      haptic("light");
                      setFilter(f.key);
                    }}
                    trailing={
                      <>
                        <span className="font-mono text-[calc(13px*var(--text-scale,1))] tabular-nums text-faint">
                          {f.count}
                        </span>
                        <span className="grid w-5 place-items-center">
                          {selected && (
                            <>
                              <Check className="size-4 text-primary-dim" aria-hidden />
                              <span className="sr-only">Selected</span>
                            </>
                          )}
                        </span>
                      </>
                    }
                  />
                );
              })}
            </div>
          </ListGroup>
          {groupPaths.length > 0 && (
            <ListGroup
              footer={showAll ? "Groups stay open while a filter or search is on." : undefined}
            >
              <ListCell
                leading={
                  anyCollapsed ? (
                    <ChevronsUpDown className="size-4" aria-hidden />
                  ) : (
                    <ChevronsDownUp className="size-4" aria-hidden />
                  )
                }
                title={anyCollapsed ? "Expand every group" : "Collapse every group"}
                onClick={toggleAll}
                disabled={showAll}
              />
            </ListGroup>
          )}
        </div>
      </Sheet>

      {!ready && hasFailed(projectId) ? (
        <EmptyState
          icon={FlaskConical}
          title="Couldn't load these checks"
          hint="Check your connection, then try again."
          action={
            <Button size="sm" onClick={() => openProject(projectId)}>
              Try again
            </Button>
          }
        />
      ) : !ready ? (
        <ChecksSkeleton />
      ) : total === 0 ? (
        <EmptyState
          icon={FlaskConical}
          title="No checks on this project yet"
          hint="List what needs to work before it ships: logins, payments, the flows a client will try first."
          action={
            canEdit && addAt !== "" ? (
              <Button size="sm" onClick={() => setAddAt("")}>
                <ListPlus className="size-3.5" aria-hidden />
                Add checks
              </Button>
            ) : undefined
          }
        />
      ) : visible.length === 0 && textsLoading ? (
        <EmptyState icon={Search} title="Searching…" hint="Looking through the steps too." />
      ) : visible.length === 0 ? (
        <EmptyState
          icon={Search}
          title="Nothing matches"
          hint="Try another filter or search."
          action={
            <Button
              size="sm"
              onClick={() => {
                setFilter("all");
                setQuery("");
              }}
            >
              Clear filters
            </Button>
          }
        />
      ) : (
        <div className="space-y-4">
          {tree.children.map((node) => (
            <GroupSection key={node.path} node={node} tree={treeProps} />
          ))}
          {tree.cases.length > 0 && (
            <section>
              {tree.children.length > 0 && (
                <h3 className="mb-1.5 px-1 text-xs font-medium uppercase tracking-wide text-faint">
                  Other
                  <span className="ml-1.5 font-mono normal-case">
                    {tree.cases.filter((c) => c.status === "pass").length}/{tree.cases.length}
                  </span>
                </h3>
              )}
              <CaseList cases={tree.cases} render={treeProps.renderCase} />
            </section>
          )}
        </div>
      )}
    </div>
  );
}
