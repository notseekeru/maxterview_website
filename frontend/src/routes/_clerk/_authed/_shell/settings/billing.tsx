import { createFileRoute } from "@tanstack/react-router";

import { BillingPage } from "@/pages/BillingPage";

export const Route = createFileRoute("/_clerk/_authed/_shell/settings/billing")({
    component: BillingPage,
});
