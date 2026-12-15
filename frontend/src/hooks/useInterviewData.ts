import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useRef } from "react";

import type { DashboardDims, Interview } from "@/lib/api";
import { analyticsQueryOptions, dashboardQueryOptions, interviewsQueryOptions } from "@/lib/queries";

export function useInterviews(archived: boolean) {
    const query = useInfiniteQuery(interviewsQueryOptions(archived));
    const busy = useRef(false);
    const interviews: Interview[] = query.data?.pages.flat() ?? [];

    async function refresh() {
        await query.refetch();
    }

    async function loadMore() {
        if (busy.current) return;
        busy.current = true;
        try {
            await query.fetchNextPage();
        } finally {
            busy.current = false;
        }
    }

    return {
        interviews,
        loading: query.isPending && !query.isError,
        error: query.isError ? "Could not load interviews." : null,
        refresh,
        hasMore: query.hasNextPage,
        loadMore,
    };
}

export const TREND_WINDOW = 5;

export interface InterviewDims {
    total: number;
    completed: number;
    rated: number;
    avgAccuracy: number;
    accuracyTrend: { label: string; accuracy: number }[];
    decided: number;
    hiring: number;
    avgCertainty: number | null;
    weekRuns: number;
    streak: number;
    lastRunDays: number | null;
    delta: { runs: number | null; finished: number | null; accuracy: number | null; hire: number | null };
    sparks: { runs: number[]; finished: number[]; accuracy: number[]; hire: number[] };
}

const EMPTY_DIMS: InterviewDims = {
    total: 0,
    completed: 0,
    rated: 0,
    avgAccuracy: 0,
    accuracyTrend: [],
    decided: 0,
    hiring: 0,
    avgCertainty: null,
    weekRuns: 0,
    streak: 0,
    lastRunDays: null,
    delta: { runs: null, finished: null, accuracy: null, hire: null },
    sparks: { runs: [], finished: [], accuracy: [], hire: [] },
};

// Labels are built here so the chart stays a pure renderer. A repeated date gains the run time, or
// same-day runs render identical "09-09" ticks.
function trendLabel(iso: string, dateRepeats: boolean): string {
    const md = iso.slice(5, 10).replace("-", "/");
    return dateRepeats ? `${md} ${iso.slice(11, 16)}` : md;
}

function toDims(d: DashboardDims): InterviewDims {
    const dates = d.accuracy_trend.map((p) => p.created_at.slice(0, 10));
    const accuracyTrend = d.accuracy_trend.map((p) => ({
        label: trendLabel(p.created_at, dates.filter((date) => date === p.created_at.slice(0, 10)).length > 1),
        accuracy: p.accuracy,
    }));
    return {
        total: d.total,
        completed: d.completed,
        rated: d.rated,
        avgAccuracy: d.avg_accuracy,
        accuracyTrend,
        decided: d.decided,
        hiring: d.hiring,
        avgCertainty: d.avg_certainty,
        weekRuns: d.week_runs,
        streak: d.streak,
        lastRunDays: d.last_run_days,
        delta: {
            runs: d.week_runs + d.prior_week_runs === 0 ? null : d.week_runs - d.prior_week_runs,
            finished: d.week_finished + d.prior_week_finished === 0 ? null : d.week_finished - d.prior_week_finished,
            accuracy: d.delta_accuracy,
            hire: d.delta_hire,
        },
        sparks: { runs: d.daily_runs, finished: d.daily_finished, accuracy: accuracyTrend.map((p) => p.accuracy), hire: d.hire_spark },
    };
}

export function useDashboard() {
    const query = useQuery({
        ...dashboardQueryOptions,
        select: (stats) => ({ dims: toDims(stats), stats }),
    });
    return {
        dims: query.data?.dims ?? EMPTY_DIMS,
        stats: query.data?.stats ?? null,
        error: query.isError ? "Could not load the dashboard." : null,
        loading: query.isPending && !query.isError,
    };
}

export function useAnalytics() {
    const query = useQuery(analyticsQueryOptions);
    return {
        data: query.data ?? null,
        error: query.isError ? "Could not load your analytics." : null,
        loading: query.isPending && !query.isError,
    };
}
