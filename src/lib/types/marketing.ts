import { type Currency } from "@/lib/types/management";

/* ── Marketing: the agency arm ──────────────────────────────────────────────
 *
 * Kagu's marketing team working for other companies. Client is the root
 * object — every row below belongs to exactly one. The unit of work is a POST
 * (0068, second pass): four states, a date, a link. The old ten-rung creative
 * ladder, review threads and client login accounts were dropped in the same
 * migration — approvals happen off-app, and the section tracks schedule,
 * budget and what went out.
 */

export type ClientStatus = "active" | "paused" | "ended";

/**
 * How Kagu is paid. All three are live options and the answer is deliberately
 * undecided (see MARKETING.md D4) — the storage does not wait for the business
 * model, so deciding it later costs nothing.
 */
export type EngagementKind = "retainer" | "project" | "ad_fee";

/** Whose ad account is charged. 'client' today, always; see 0062. */
export type AdAccountOwner = "client" | "kagu";

export type Client = {
  id: string;
  name: string;
  status: ClientStatus;
  currency: Currency;
  engagement_kind: EngagementKind;
  /** Videos owed per month on a retainer. Null for project work. */
  monthly_deliverables: number | null;
  ad_account_owner: AdAccountOwner;
  brand_notes: string | null;
  is_demo: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

/**
 * A post's life, in order: an idea, being made, dated and queued, out. The
 * transitions live in lib/posts.ts so the ladder is defined once.
 */
export type PostStatus = "idea" | "making" | "scheduled" | "posted";

/** One thing that goes out for a client (0068, second pass). */
export type MarketingPost = {
  id: string;
  client_id: string;
  campaign_id: string | null;
  title: string;
  channel: string;
  status: PostStatus;
  publish_on: string | null;
  /** The live link once it's out. */
  url: string | null;
  owner_id: string | null;
  notes: string | null;
  is_demo: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type CampaignStatus = "idea" | "planned" | "running" | "done";

export type AdPlatform = "meta" | "tiktok" | "google" | "other";

export type GoalMetric = "reach" | "leads" | "sales" | "followers";

export type MarketingCampaign = {
  id: string;
  /** Null only on rows predating 0063; those can hold no creatives. */
  client_id: string | null;
  name: string;
  channel: string;
  /** Where the money goes, as opposed to `channel` (where the content goes). */
  platform: AdPlatform | null;
  status: CampaignStatus;
  starts_on: string | null;
  ends_on: string | null;
  budget: number | null;
  goal_metric: GoalMetric | null;
  goal_target: number | null;
  /** What actually went out, from the ad import. Never typed by hand. */
  spend_actual: number;
  currency: Currency;
  url: string | null;
  notes: string | null;
  /** The two fields that make a finished campaign teach something. */
  retro_worked: string | null;
  retro_avoid: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

/**
 * A shelf link — the Drive folder, the brand kit (0070). `client_id` carries
 * the scope: null = the team's own shelf, set = that client's shelf.
 */
export type MarketingLink = {
  id: string;
  client_id: string | null;
  title: string;
  url: string;
  note: string | null;
  sort: number;
  is_demo: boolean;
  created_by: string | null;
  created_at: string;
};
