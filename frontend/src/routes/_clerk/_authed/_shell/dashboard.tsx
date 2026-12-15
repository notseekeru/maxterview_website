import { createFileRoute } from "@tanstack/react-router";
import { parseUpgradeSearch } from "@/lib/search";
import { AppHome } from "@/pages/AppHome";

export const Route = createFileRoute("/_clerk/_authed/_shell/dashboard")({
    validateSearch: parseUpgradeSearch,
    component: DashboardRoute,
});

function DashboardRoute() {
    const search = Route.useSearch();
    return <AppHome upgradePending={search.upgrade === "pending"} />;
}
