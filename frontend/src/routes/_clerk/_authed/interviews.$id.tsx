import { createFileRoute, useNavigate } from "@tanstack/react-router";

import { InterviewChat } from "@/components/InterviewChat";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";

export const Route = createFileRoute("/_clerk/_authed/interviews/$id")({
    component: InterviewRoute,
});

function InterviewRoute() {
    useDocumentTitle("Interview");
    const navigate = useNavigate();
    const { id } = Route.useParams();
    return <InterviewChat interviewId={id} onExit={() => navigate({ to: "/dashboard" })} />;
}
