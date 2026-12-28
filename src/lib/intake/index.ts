/**
 * Client input packs — the questions Kagu has to ask a business before it can
 * build anything for them, and the rules that decide when the answers are
 * enough to start.
 *
 * ── Why the catalogue lives in TypeScript ───────────────────────────────────
 *
 * The database (0072) owns the ANSWERS. It does not own the questions, and it
 * shouldn't: the catalogue changes every time Kagu learns a better way to ask
 * something, both sides of the app (the client's form and the team's read-only
 * review) have to agree on the same completion arithmetic, and a schema
 * migration per reworded hint would be absurd. So the packs are data here, and
 * the storage is two generic shapes — scalar answers keyed by
 * `pack.card.field`, and repeating rows keyed by `pack.card`.
 *
 * ── Why there is more than one pack ─────────────────────────────────────────
 *
 * `general` is the neutral pack: it asks the questions every build needs, in
 * the general form ("anything booked by time" rather than courts). It is the
 * default and the right answer for most projects.
 *
 * A REAL client, though, gets asked in their own vocabulary. Touch Padel are
 * not buying "bookable resources", they have courts; they don't sell "products
 * and services", they have a menu and a kitchen with recipes in it. `touch-padel`
 * is that pack, and it is a faithful port of the input form written for them —
 * same questions, same order, same bilingual labels, same conditional reveals.
 * The generic one would have got vaguer answers, and vague answers are what
 * this whole exercise exists to stop.
 *
 * `projects.intake_pack` (0073) says which one a project uses. Adding a third
 * is adding an entry to INTAKE_PACKS.
 *
 * ── English and Arabic ──────────────────────────────────────────────────────
 *
 * Every label, hint and option carries an optional `*Ar`. This is not
 * localisation — the app's chrome stays English — it is the pack speaking the
 * client's language while the team still reads it. The person filling this in
 * runs a business in Baghdad; the person reading the answers sits in Istanbul.
 * Both have to understand the same page at the same time, which is why the
 * Arabic sits WITH the English rather than behind a language switch.
 *
 * `rtl` on a field marks a field whose CONTENT is Arabic (the Arabic half of a
 * bilingual menu item), so the input renders right-to-left.
 *
 * ── Adding a question ───────────────────────────────────────────────────────
 *
 * Add the field to its card. The form renders it, the meter counts it (if
 * `required`), the review shows it. NEVER change an existing `key`: it is the
 * storage key, and renaming one orphans every answer already given under it.
 */
export * from "./schema";
export * from "./packs";
export * from "./answers";
export * from "./progress";
