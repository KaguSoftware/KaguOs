import type { Metadata } from "next";
import { PageHeader } from "@/components/shell/page-header";
import { LiveRefresh } from "@/components/shell/live-refresh";
import { CalendarView } from "@/components/calendar/calendar-view";
import { getSessionContext } from "@/lib/data/session";
import { isTeamMember } from "@/lib/agreed/access";
import { getCalendar } from "@/lib/calendar/data";
import { monthDays, parseMonth } from "@/lib/calendar/logic";
import { todayInIstanbul } from "@/lib/utils";

export const metadata: Metadata = { title: "Calendar" };

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ m?: string | string[] }> }) {
  const [{ m }, ctx] = await Promise.all([searchParams, getSessionContext()]);
  const today = todayInIstanbul();
  const month = parseMonth(typeof m === "string" ? m : undefined, today);
  const days = monthDays(month);
  const [entries, team] = await Promise.all([
    getCalendar(ctx, days[0], days[days.length - 1]),
    isTeamMember(ctx),
  ]);
  return (
    <>
      <LiveRefresh tables={["debug_tasks", "projects", "reminders", ...(team ? ["team_items", "team_meetings"] : [])]} />
      <PageHeader title="Calendar" description="Everything with a date, from the parts of KaguOS you can open." phoneDescription={false} />
      <CalendarView key={month} month={month} days={days} entries={entries} today={today} />
    </>
  );
}
