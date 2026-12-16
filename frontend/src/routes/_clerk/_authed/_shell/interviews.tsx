import { createFileRoute, useNavigate } from "@tanstack/react-router";

import { InterviewsPage } from "@/pages/InterviewsPage";

export const Route = createFileRoute("/_clerk/_authed/_shell/interviews")({
    validateSearch: (search: Record<string, unknown>): { view?: "archived" } => (search.view === "archived" ? { view: "archived" } : {}),
    component: InterviewsRoute,
});

function InterviewsRoute() {
    const search = Route.useSearch();
    const navigate = useNavigate({ from: Route.fullPath });
    const view = search.view === "archived" ? "archived" : "active";
    return <InterviewsPage view={view} onViewChange={(next) => void navigate({ search: next === "archived" ? { view: "archived" } : {} })} />;
}
