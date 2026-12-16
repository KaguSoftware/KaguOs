import { Landmark } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { LinkButton } from "@/components/ui/link-button";

export default function FinanceNotFound() {
  return (
    <EmptyState
      icon={Landmark}
      title="Not found"
      hint="That finance record doesn't exist, or it isn't visible to you."
      action={<LinkButton href="/finance" variant="outline">Back to overview</LinkButton>}
    />
  );
}
