import { createFileRoute } from "@tanstack/react-router";

import { AnalyticsPage } from "@/pages/AnalyticsPage";

export const Route = createFileRoute("/_clerk/_authed/_shell/analytics")({
    component: AnalyticsPage,
});
