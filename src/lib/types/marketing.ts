import type { Row } from "@/lib/db-row";

/* ── Marketing: the agency arm ──────────────────────────────────────────────
 *
 * Kagu's marketing team working for other companies. Client is the root
 * object — every row below belongs to exactly one. The unit of work is a POST
 * (0068, second pass): four states, a date, a link. The old ten-rung creative
 * ladder, review threads and client login accounts were dropped in the same
 * migration — approvals happen off-app, and the section tracks schedule,
 * budget and what went out.
 */

export type ClientStatus = Client["status"];

/**
 * How Kagu is paid. All three are live options and the answer is deliberately
 * undecided (see MARKETING.md D4) — the storage does not wait for the business
 * model, so deciding it later costs nothing.
 */
export type EngagementKind = Client["engagement_kind"];

/** Whose ad account is charged. 'client' today, always; see 0062. */
export type AdAccountOwner = Client["ad_account_owner"];

/**
 * Columns:
 * monthly_deliverables: Videos owed per month on a retainer. Null for project work.
 */
export type Client = Row<"clients">;

/**
 * A post's life, in order: an idea, being made, dated and queued, out. The
 * transitions live in lib/posts.ts so the ladder is defined once.
 */
export type PostStatus = MarketingPost["status"];

/** One thing that goes out for a client (0068, second pass).  *
 * Columns:
 * url: The live link once it's out.
 */
export type MarketingPost = Row<"marketing_posts">;

export type CampaignStatus = MarketingCampaign["status"];

export type AdPlatform = NonNullable<MarketingCampaign["platform"]>;

export type GoalMetric = NonNullable<MarketingCampaign["goal_metric"]>;

/**
 * Columns:
 * client_id: Null only on rows predating 0063; those can hold no creatives.
 * platform: Where the money goes, as opposed to `channel` (where the content goes).
 * spend_actual: What actually went out, from the ad import. Never typed by hand.
 * retro_worked: The two fields that make a finished campaign teach something.
 */
export type MarketingCampaign = Row<"marketing_campaigns">;

/**
 * A shelf link — the Drive folder, the brand kit (0070). `client_id` carries
 * the scope: null = the team's own shelf, set = that client's shelf.
 */
export type MarketingLink = Row<"marketing_links">;
