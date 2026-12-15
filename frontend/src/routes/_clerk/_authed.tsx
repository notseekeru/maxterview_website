import { createFileRoute, Outlet } from "@tanstack/react-router";
import { lazy, Suspense } from "react";

import { GateLoading } from "@/components/GateLoading";
import { clerkEnabled } from "@/lib/config";

// AI HERE: Clerk loads only inside _clerk, so auth stays a component gate; child route loaders would run before it.
// Upgrade path is auth in router context above RouterProvider, which lets routes prefetch through loaders.
const RequireAuth = lazy(() => import("@/components/ClerkGate").then((m) => ({ default: m.RequireAuth })));

export const Route = createFileRoute("/_clerk/_authed")({
    component: RequireAuthRoute,
});

function RequireAuthRoute() {
    if (!clerkEnabled) return <Outlet />;
    return (
        <Suspense fallback={<GateLoading />}>
            <RequireAuth />
        </Suspense>
    );
}
