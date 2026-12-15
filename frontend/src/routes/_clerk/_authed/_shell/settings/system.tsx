import { createFileRoute } from "@tanstack/react-router";

import { SystemSettingsPage } from "@/pages/SystemSettingsPage";

export const Route = createFileRoute("/_clerk/_authed/_shell/settings/system")({
    component: SystemSettingsPage,
});
