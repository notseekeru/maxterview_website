import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";

import { CreateInterviewForm } from "@/components/CreateInterviewForm";
import { InterviewList } from "@/components/InterviewList";
import { Page } from "@/components/PagePrimitives";
import { useInterviews } from "@/hooks/useInterviewData";
import { archiveInterview, deleteInterview, regenerateFeedback, unarchiveInterview } from "@/lib/api";
import { queryKeys } from "@/lib/queries";

export function InterviewsPage() {
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const [view, setView] = useState<"active" | "archived">("active");
    const { interviews, loading, error, refresh, hasMore, loadMore } = useInterviews(view === "archived");

    async function refreshRunLists() {
        await Promise.all([queryClient.invalidateQueries({ queryKey: queryKeys.interviews }), queryClient.invalidateQueries({ queryKey: queryKeys.dashboard }), queryClient.invalidateQueries({ queryKey: queryKeys.analytics })]);
    }

    const remove = useMutation({ mutationFn: deleteInterview, onSuccess: refreshRunLists });
    const archive = useMutation({
        mutationFn: ({ id, archived }: { id: string; archived: boolean }) => (archived ? archiveInterview(id) : unarchiveInterview(id)),
        onSuccess: refreshRunLists,
    });
    const rescore = useMutation({ mutationFn: regenerateFeedback, onSuccess: refreshRunLists });

    async function onDelete(id: string) {
        await remove.mutateAsync(id);
    }

    async function onArchive(id: string, archived: boolean) {
        await archive.mutateAsync({ id, archived });
    }

    async function onRescore(id: string) {
        await rescore.mutateAsync(id);
    }

    return (
        <Page title="Interviews" wide>
            <section id="new-interview" className="scroll-mt-20">
                <CreateInterviewForm onCreated={(id) => void navigate({ to: "/interviews/$id", params: { id } })} />
            </section>

            <InterviewList
                interviews={interviews}
                loading={loading}
                error={error}
                view={view}
                onViewChange={setView}
                hasMore={hasMore}
                onLoadMore={() => void loadMore()}
                onRefresh={() => void refresh()}
                onOpen={(id) => void navigate({ to: "/interviews/$id", params: { id } })}
                onDelete={onDelete}
                onArchive={onArchive}
                onRescore={onRescore}
            />
        </Page>
    );
}
