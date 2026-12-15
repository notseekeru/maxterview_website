import { createFileRoute, Outlet } from "@tanstack/react-router";
import { lazy, Suspense } from "react";

import { GateLoading } from "@/components/GateLoading";
import { clerkEnabled } from "@/lib/config";

// No ClerkProvider above the router on purpose: the public landing route must not download the auth SDK.
// The provider lives in the lazy <ClerkLayout> and renders here.
const ClerkLayout = lazy(() => import("@/components/ClerkGate").then((m) => ({ default: m.ClerkLayout })));

export const Route = createFileRoute("/_clerk")({
    component: ClerkRoute,
});

function ClerkRoute() {
    if (!clerkEnabled) return <Outlet />;
    return (
        <Suspense fallback={<GateLoading />}>
            <ClerkLayout />
        </Suspense>
    );
}
