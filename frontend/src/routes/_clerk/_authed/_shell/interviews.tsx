import { createFileRoute } from "@tanstack/react-router";

import { InterviewsPage } from "@/pages/InterviewsPage";

export const Route = createFileRoute("/_clerk/_authed/_shell/interviews")({
    component: InterviewsPage,
});
