import { SearchX } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { LinkButton } from "@/components/ui/link-button";

export default function AppNotFound() {
  return (
    <EmptyState
      icon={SearchX}
      title="Not found"
      hint="This was deleted, or it isn't visible to you."
      action={<LinkButton href="/" variant="outline">Back to dashboard</LinkButton>}
    />
  );
}
