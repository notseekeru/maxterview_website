import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";

import { getAnalytics, getDashboardDims, getOffer, getResume, getResumeReview, getUsage, getVoiceCapability, listInterviews, listResumes, listTemplates } from "@/lib/api";

const PAGE = 50;

export const queryKeys = {
    usage: ["usage"] as const,
    dashboard: ["dashboard"] as const,
    analytics: ["analytics"] as const,
    interviews: ["interviews"] as const,
    templates: ["templates"] as const,
    resumes: ["resumes"] as const,
    resume: (id: string) => ["resume", id] as const,
    resumeReview: (id: string) => ["resumeReview", id] as const,
    voiceCapability: ["voiceCapability"] as const,
    offer: (id: string) => ["offer", id] as const,
};

export const usageQueryOptions = queryOptions({ queryKey: queryKeys.usage, queryFn: getUsage });
export const dashboardQueryOptions = queryOptions({ queryKey: queryKeys.dashboard, queryFn: getDashboardDims });
export const analyticsQueryOptions = queryOptions({ queryKey: queryKeys.analytics, queryFn: getAnalytics });
export const templatesQueryOptions = queryOptions({ queryKey: queryKeys.templates, queryFn: listTemplates });
export const resumesQueryOptions = queryOptions({ queryKey: queryKeys.resumes, queryFn: listResumes });

export const interviewsQueryOptions = (archived: boolean) =>
    infiniteQueryOptions({
        queryKey: [...queryKeys.interviews, archived] as const,
        queryFn: ({ pageParam }) => listInterviews(PAGE, pageParam, archived),
        initialPageParam: 0,
        getNextPageParam: (lastPage, _pages, lastPageParam) => (lastPage.length === PAGE ? lastPageParam + PAGE : undefined),
    });

export const resumeQueryOptions = (id: string) => queryOptions({ queryKey: queryKeys.resume(id), queryFn: () => getResume(id) });
export const resumeReviewQueryOptions = (id: string) => queryOptions({ queryKey: queryKeys.resumeReview(id), queryFn: () => getResumeReview(id) });
export const offerQueryOptions = (interviewId: string) => queryOptions({ queryKey: queryKeys.offer(interviewId), queryFn: () => getOffer(interviewId) });

export const voiceCapabilityQueryOptions = queryOptions({
    queryKey: queryKeys.voiceCapability,
    queryFn: getVoiceCapability,
    retry: 1,
    retryDelay: 800,
    staleTime: "static",
});
