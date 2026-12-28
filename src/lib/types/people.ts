
export const SECTIONS = [
  "work",
  "learn",
  "management",
  "debug",
  "marketing",
  "comms",
  "chat",
  "status",
  "testing",
] as const;

export type Section = (typeof SECTIONS)[number];

export const SECTION_LABELS: Record<Section, string> = {
  work: "Kagu Work",
  learn: "Kagu Learn",
  management: "Kagu Management",
  debug: "Kagu Debug",
  marketing: "Kagu Marketing",
  comms: "Kagu Comms",
  chat: "Kagu Chat",
  // Not a destination — a feature gate. Owns the presence dots, the status
  // emoji/note, available-to-call, and the editor for your own status.
  status: "Team Status",
  testing: "Kagu Testing",
};

/**
 * Self-set presence status. The model is three honest signals that never speak
 * for each other: a live online dot (automatic, from presence channels — not
 * here), this manual status (emoji + label/note), and `available_to_call` (the
 * one availability signal). Presets are just SHORTCUTS: picking "In a meeting"
 * pre-fills an emoji + label + a sensible call default, all overridable. There
 * is no separate "custom" kind anymore — every status is emoji + optional text.
 */
export type StatusKind =
  | "none"
  | "working"
  | "focus"
  | "meeting"
  | "break"
  | "eating"
  | "away"
  | "chilling"
  | "sleeping"
  | "off"
  | "custom";

export const STATUS_KINDS: StatusKind[] = [
  "none",
  "working",
  "focus",
  "meeting",
  "break",
  "eating",
  "away",
  "chilling",
  "sleeping",
  "off",
  "custom",
];

export type StatusPreset = {
  /** Emoji shown on the avatar badge. Empty for `none`; user-picked for `custom`. */
  emoji: string;
  label: string;
  /** Sensible default for available_to_call when this preset is picked (overridable). */
  callDefault: boolean;
};

/**
 * The preset shortcuts. `custom` carries no fixed emoji/label — the user
 * supplies both — so its entry here is just the picker's default seed.
 */
export const STATUS_PRESETS: Record<StatusKind, StatusPreset> = {
  none: { emoji: "", label: "No status", callDefault: false },
  working: { emoji: "🛠️", label: "Working", callDefault: true },
  focus: { emoji: "🧠", label: "Deep focus", callDefault: false },
  meeting: { emoji: "📅", label: "In a meeting", callDefault: false },
  break: { emoji: "☕", label: "On a break", callDefault: false },
  eating: { emoji: "🍜", label: "Eating", callDefault: false },
  away: { emoji: "🚶", label: "Not home", callDefault: true },
  chilling: { emoji: "🛋️", label: "Chilling", callDefault: true },
  sleeping: { emoji: "😴", label: "Sleeping", callDefault: false },
  off: { emoji: "🌙", label: "Off today", callDefault: false },
  custom: { emoji: "💬", label: "Custom…", callDefault: false },
};

/**
 * What kind of person this account is — the app's second role axis, alongside
 * `is_admin` and section membership. Until 0062 there was only one answer and
 * it was implicit: every user was one of the 8.
 *
 * A `client` is an outsider with a login: someone at a business Kagu is
 * building for, who fills in their own project's input pack (0072). They are
 * barred from every section gate in the database (0062 §4), not merely hidden
 * from them in the UI, and they see only the projects assigned to them.
 *
 * The two kinds are exclusive by construction: a client cannot be an admin and
 * cannot hold a section, enforced as a check constraint AND inside the four
 * gate functions, so neither one alone can be undone by accident.
 */
export type ProfileKind = "member" | "client";

export const PROFILE_KINDS: ProfileKind[] = ["member", "client"];

export const PROFILE_KIND_LABELS: Record<ProfileKind, string> = {
  member: "Team member",
  client: "Client",
};

export type Profile = {
  id: string;
  email: string;
  full_name: string | null;
  /** Member or client. Defaults to 'member' so an older row reads as a colleague. */
  kind: ProfileKind;
  is_admin: boolean;
  color: string | null;
  showcase_mode: boolean;
  /** When this user was last active (throttled to ~5 min). Null = never seen. */
  last_seen_at: string | null;
  /** Self-set presence status (team widget). */
  status_kind: StatusKind;
  /** Emoji shown on the avatar badge — preset-seeded or user-picked. Null = none. */
  status_emoji: string | null;
  /** Optional free-text note, allowed alongside any status kind. */
  status_text: string | null;
  /** "I'm reachable for a quick call right now." */
  available_to_call: boolean;
  /** Optional expiry on the status — "on a break till 15:00". Null = open-ended. */
  status_until: string | null;
  created_at: string;
};

/** One teammate as the presence panel needs them (sidebar + team list). */
export type PresencePerson = {
  id: string;
  name: string;
  color: string;
  last_seen_at: string | null;
  status_kind: StatusKind;
  status_emoji: string | null;
  status_text: string | null;
  available_to_call: boolean;
  /** Optional expiry — "on a break till 15:00". Null = open-ended. */
  status_until: string | null;
};

/** id → display name + identity color (css), used wherever names render. */
export type MembersMap = Record<string, { name: string; color: string }>;

export type SectionMembership = {
  user_id: string;
  section: Section;
  /** 'read' = see the section, change nothing in it. Defaults to 'write' (0053). */
  access: "read" | "write";
  created_at: string;
};
