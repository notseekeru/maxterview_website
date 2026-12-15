import { createRootRoute, Outlet } from "@tanstack/react-router";
import { lazy, Suspense } from "react";

import { AppThemeSync } from "@/components/AppThemeSync";
import { AuthMisconfigBanner } from "@/components/AuthMisconfigBanner";
import { ErrorBoundary } from "@/components/ErrorBoundary";

const RouterDevtools = import.meta.env.DEV ? lazy(() => import("@tanstack/react-router-devtools").then((m) => ({ default: m.TanStackRouterDevtools }))) : null;
const QueryDevtools = import.meta.env.DEV ? lazy(() => import("@tanstack/react-query-devtools").then((m) => ({ default: m.ReactQueryDevtools }))) : null;

export const Route = createRootRoute({
    component: RootLayout,
});

function RootLayout() {
    return (
        <>
            <AppThemeSync />
            <AuthMisconfigBanner />
            <ErrorBoundary>
                <Outlet />
            </ErrorBoundary>
            {RouterDevtools && QueryDevtools && (
                <Suspense fallback={null}>
                    <RouterDevtools position="bottom-right" />
                    <QueryDevtools buttonPosition="bottom-right" />
                </Suspense>
            )}
        </>
    );
}
