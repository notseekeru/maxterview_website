import { createFileRoute } from "@tanstack/react-router";

import { AccountSettingsPage } from "@/pages/AccountSettingsPage";

export const Route = createFileRoute("/_clerk/_authed/_shell/settings/account")({
    component: AccountSettingsPage,
});
