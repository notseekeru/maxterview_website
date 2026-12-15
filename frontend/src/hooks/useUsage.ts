import { useQuery } from "@tanstack/react-query";

import { usageQueryOptions } from "@/lib/queries";

export function useUsage() {
    const { data, isError, isPending } = useQuery(usageQueryOptions);
    return { usage: data ?? null, failed: isError, loading: isPending && !isError };
}
