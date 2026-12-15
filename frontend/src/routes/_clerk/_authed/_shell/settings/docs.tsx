import { createFileRoute } from "@tanstack/react-router";

import { DocsPage } from "@/pages/DocsPage";

export const Route = createFileRoute("/_clerk/_authed/_shell/settings/docs")({
    component: DocsPage,
});
