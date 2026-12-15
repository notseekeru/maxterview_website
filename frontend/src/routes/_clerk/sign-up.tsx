import { createFileRoute, Navigate } from "@tanstack/react-router";
import { lazy, Suspense } from "react";

import { GateLoading } from "@/components/GateLoading";
import { clerkEnabled } from "@/lib/config";
import { parseRedirectSearch } from "@/lib/search";

const AuthPage = lazy(() => import("@/components/ClerkGate").then((m) => ({ default: m.AuthPage })));

export const Route = createFileRoute("/_clerk/sign-up")({
    validateSearch: parseRedirectSearch,
    component: SignUpRoute,
});

function SignUpRoute() {
    const search = Route.useSearch();
    if (!clerkEnabled) return <Navigate to="/dashboard" replace />;
    return (
        <Suspense fallback={<GateLoading />}>
            <AuthPage mode="sign-up" target={search.redirect_url} />
        </Suspense>
    );
}
