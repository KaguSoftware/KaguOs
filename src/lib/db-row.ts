import type { Database } from "@/lib/database.types";

type Tables = Database["public"]["Tables"];

/**
 * A table's row as the database defines it. `Overrides` is for what the
 * generator can't know (the shape inside a jsonb column, a numeric read as a
 * string). It may only name columns the table has, so a renamed or dropped
 * column fails the type check here.
 */
export type Row<
  Table extends keyof Tables,
  Overrides extends Partial<Record<keyof Tables[Table]["Row"], unknown>> &
    Record<Exclude<keyof Overrides, keyof Tables[Table]["Row"]>, never> = Record<never, never>,
> = Omit<Tables[Table]["Row"], keyof Overrides> & Overrides;
