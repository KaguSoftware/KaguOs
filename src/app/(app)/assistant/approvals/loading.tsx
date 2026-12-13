import { AssistantApprovalsPane } from "@/components/skeletons/routes/assistant";

/**
 * Inside assistant/layout.tsx, which keeps its header and tabs on screen (the
 * tab already on the destination): only the pane loads, so only the pane is
 * drawn. Opened from another section, the app-wide boundary draws the whole
 * screen instead (assistantRoutes).
 */
export default function Loading() {
  return <AssistantApprovalsPane />;
}
