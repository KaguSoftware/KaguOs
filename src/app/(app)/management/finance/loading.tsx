import { RouteProgress } from "@/components/shell/route-progress";

// The app's thin top progress bar, not a skeleton. This boundary also covers
// every route nested under /management/finance (new transaction, new recurring,
// the edit pages), so a dashboard-shaped skeleton here flashed tiles and charts
// before a form; and on a phone, where the header lives in the nav bar and the
// tiles sit two to a row, it didn't match the dashboard either.
export default function FinanceLoading() {
  return <RouteProgress />;
}
