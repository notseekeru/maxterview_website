import { createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense } from "react";

import { GateLoading } from "@/components/GateLoading";

const AppShell = lazy(() => import("@/components/AppShell").then((m) => ({ default: m.AppShell })));

export const Route = createFileRoute("/_clerk/_authed/_shell")({
    component: ShellRoute,
});

function ShellRoute() {
    return (
        <Suspense fallback={<GateLoading />}>
            <AppShell />
        </Suspense>
    );
}
