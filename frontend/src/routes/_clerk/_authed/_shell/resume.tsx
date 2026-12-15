import { createFileRoute } from "@tanstack/react-router";

import { ResumePage } from "@/pages/ResumePage";

export const Route = createFileRoute("/_clerk/_authed/_shell/resume")({
    component: ResumePage,
});
