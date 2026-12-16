import { useClerk, useUser } from "@clerk/react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, Outlet, useNavigate } from "@tanstack/react-router";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/AppIcons";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { LABEL } from "@/components/PagePrimitives";
import { UsageBadge } from "@/components/UsageBadge";
import { Button } from "@/components/ui/button";
import { clerkEnabled } from "@/lib/config";
import { NAV, type NavItem } from "@/lib/nav";
import { cn } from "@/lib/utils";

const RAIL_KEY = "maxterview.rail";

export function AppShell() {
    // Persisted so the rail the user chose survives a reload; the mobile drawer is its own thing.
    const [collapsed, setCollapsed] = useState(() => typeof localStorage !== "undefined" && localStorage.getItem(RAIL_KEY) === "collapsed");
    useEffect(() => {
        localStorage.setItem(RAIL_KEY, collapsed ? "collapsed" : "expanded");
    }, [collapsed]);

    return (
        <div className="min-h-screen">
            <a href="#main" className="absolute top-4 left-[-9999px] focus-visible:left-4 focus-visible:z-50 focus-visible:rounded-md focus-visible:border focus-visible:border-border focus-visible:bg-background focus-visible:px-3 focus-visible:py-2 focus-visible:text-sm">
                Skip to content
            </a>
            <aside className={cn("fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-border bg-background transition-[width] duration-200 motion-reduce:transition-none lg:flex", collapsed ? "w-16" : "w-60")}>
                <div className={cn("flex h-14 shrink-0 items-center gap-1 border-b border-border", collapsed ? "justify-center px-2" : "justify-between pr-2")}>
                    {!collapsed && <Brand />}
                    <Button variant="ghost" size="icon" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-expanded={!collapsed} onClick={() => setCollapsed((value) => !value)}>
                        <Icon name="panel" className={cn("h-4 w-4 transition-transform motion-reduce:transition-none", collapsed && "rotate-180")} />
                    </Button>
                </div>
                <NavBody collapsed={collapsed} onNavigate={() => undefined} />
                <div className={cn("mt-auto border-t border-border p-3", collapsed && "px-2")}>
                    <div className={cn("flex items-center", collapsed ? "justify-center" : "justify-start")}>
                        <SessionFooter showName={!collapsed} />
                    </div>
                </div>
            </aside>

            <div className={cn("flex min-h-screen flex-col transition-[padding-left] duration-200 motion-reduce:transition-none", collapsed ? "lg:pl-16" : "lg:pl-60")}>
                <MobileTopBar />
                <main id="main" className="min-w-0 flex-1">
                    <ErrorBoundary inline>
                        <Outlet />
                    </ErrorBoundary>
                </main>
            </div>
        </div>
    );
}

function Brand() {
    return (
        <Link to="/" className="flex h-14 shrink-0 items-center border-b border-transparent px-4 text-left font-serif text-lg tracking-[-0.015em] hover:opacity-70">
            maxterview
        </Link>
    );
}

function NavBody({ collapsed, onNavigate }: { collapsed: boolean; onNavigate: () => void }) {
    return (
        <nav className={cn("flex-1 overflow-y-auto overscroll-contain py-3", collapsed ? "px-2" : "px-3")}>
            <div className="space-y-6">
                {NAV.map((section) => (
                    <div key={section.id} className="space-y-1">
                        {section.title && !collapsed && <p className={cn("px-3 pt-2 pb-1", LABEL)}>{section.title}</p>}
                        {section.items.map((item) => (
                            <RailItem key={item.to} item={item} collapsed={collapsed} onNavigate={onNavigate} />
                        ))}
                    </div>
                ))}
            </div>
        </nav>
    );
}

function RailItem({ item, collapsed, onNavigate }: { item: NavItem; collapsed: boolean; onNavigate: () => void }) {
    return (
        <Link
            to={item.to}
            activeOptions={{ exact: item.index }}
            onClick={onNavigate}
            title={collapsed ? item.label : undefined}
            aria-label={collapsed ? item.label : undefined}
            className={cn("flex items-center gap-3 rounded-md py-2 text-sm font-medium transition-colors", collapsed ? "justify-center px-0" : "px-3", "text-muted-foreground hover:bg-accent/60 hover:text-foreground data-[status=active]:bg-accent data-[status=active]:text-accent-foreground")}
        >
            <Icon name={item.icon} className="h-4 w-4 shrink-0" />
            {!collapsed && <span className="truncate">{item.label}</span>}
        </Link>
    );
}

function SessionFooter({ showName }: { showName: boolean }) {
    return clerkEnabled ? <ClerkSession showName={showName} /> : <DevSession />;
}

function ClerkSession({ showName }: { showName: boolean }) {
    const { user } = useUser();
    const clerk = useClerk();
    const queryClient = useQueryClient();
    const name = user?.firstName ?? user?.fullName ?? user?.username ?? user?.primaryEmailAddress?.emailAddress.split("@")[0] ?? "";
    return (
        <ProfileMenu
            trigger={
                <>
                    <Avatar url={user?.imageUrl} name={name} />
                    {showName && name && <span className="min-w-0 truncate text-sm font-medium">{name}</span>}
                </>
            }
        >
            <button type="button" onClick={() => clerk.openUserProfile()} className={MENU_ITEM}>
                Manage account
            </button>
            <button
                type="button"
                onClick={() => {
                    queryClient.clear();
                    void clerk.signOut({ redirectUrl: "/" });
                }}
                className={MENU_ITEM}
            >
                Sign out
            </button>
        </ProfileMenu>
    );
}

function DevSession() {
    return (
        <ProfileMenu
            trigger={
                <span role="status" className="rounded border border-dashed border-border px-2 py-0.5 text-xs text-muted-foreground">
                    DEV
                </span>
            }
        />
    );
}

const MENU_ITEM = "block w-full rounded-sm px-2 py-1.5 text-left text-sm hover:bg-accent focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

// AI HERE: the panel is mounted only while open, so the usage read happens on the tap and not on every
// page. The dismiss logic is RowMenu's, repeated because that menu owns a ⋮ trigger and list items only.
// Upgrade path: give RowMenu a trigger and a children slot once a third caller wants this.
function ProfileMenu({ trigger, children }: { trigger: ReactNode; children?: ReactNode }) {
    const ref = useRef<HTMLDetailsElement>(null);
    const [open, setOpen] = useState(false);
    const close = () => {
        if (ref.current) ref.current.open = false;
    };

    useEffect(() => {
        const onDocDown = (e: MouseEvent) => {
            const el = ref.current;
            if (el?.open && !el.contains(e.target as Node)) el.open = false;
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape" && ref.current) ref.current.open = false;
        };
        document.addEventListener("mousedown", onDocDown);
        document.addEventListener("keydown", onKey);
        return () => {
            document.removeEventListener("mousedown", onDocDown);
            document.removeEventListener("keydown", onKey);
        };
    }, []);

    return (
        <details ref={ref} onToggle={(e) => setOpen(e.currentTarget.open)} className="relative">
            <summary aria-label="Account menu" className="flex min-w-0 cursor-pointer list-none items-center gap-2 rounded-md p-1 text-muted-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                {trigger}
            </summary>
            {open && (
                <div className="absolute bottom-full left-0 z-40 mb-1 w-60 rounded-md border bg-popover p-3 shadow-md">
                    <UsageBadge />
                    <div className="my-3 h-px bg-border" />
                    <Link to="/settings/billing" onClick={close} className={MENU_ITEM}>
                        Billing
                    </Link>
                    {children}
                </div>
            )}
        </details>
    );
}

function Avatar({ url, name }: { url?: string; name: string }) {
    if (url) return <img src={url} alt="" width={28} height={28} className="h-7 w-7 rounded-full object-cover" />;
    const initials = name
        .split(" ")
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase())
        .join("");
    return <span className="flex h-7 w-7 items-center justify-center rounded-full bg-muted text-xs font-medium">{initials || "?"}</span>;
}

function MobileTopBar() {
    const [open, setOpen] = useState(false);
    const navigate = useNavigate();
    const close = useCallback(() => setOpen(false), []);
    const openRef = useRef<HTMLButtonElement>(null);
    const dialogRef = useRef<HTMLDivElement>(null);
    const closeRef = useRef<HTMLButtonElement>(null);

    useEffect(() => {
        if (!open) return;
        closeRef.current?.focus();
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") {
                close();
                return;
            }
            if (e.key !== "Tab" || !dialogRef.current) return;
            const items = dialogRef.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), summary, [tabindex]:not([tabindex="-1"])');
            const first = items[0];
            const last = items[items.length - 1];
            if (!first || !last) return;
            const active = document.activeElement;
            if (e.shiftKey && active === first) {
                e.preventDefault();
                last.focus();
            } else if (!e.shiftKey && active === last) {
                e.preventDefault();
                first.focus();
            }
        };
        document.addEventListener("keydown", onKey);
        return () => {
            document.removeEventListener("keydown", onKey);
            openRef.current?.focus();
        };
    }, [open, close]);

    return (
        <>
            <header className="sticky top-0 z-40 flex h-14 items-center justify-between border-b border-border bg-background/95 px-4 backdrop-blur lg:hidden">
                <Link to="/" className="font-serif text-lg tracking-[-0.015em] hover:opacity-70">
                    maxterview
                </Link>
                <Button ref={openRef} variant="ghost" size="icon" aria-label="Open navigation" onClick={() => setOpen(true)}>
                    <Icon name="menu" className="h-5 w-5" />
                </Button>
            </header>

            {open && (
                <div ref={dialogRef} className="fixed inset-0 z-50 overscroll-contain lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
                    <button type="button" aria-label="Close navigation" className="absolute inset-0 bg-black/50" onClick={close} />
                    <div className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col border-r border-border bg-background">
                        <div className="flex h-14 items-center justify-between border-b border-border px-4">
                            <span className="font-serif text-lg tracking-[-0.015em]">maxterview</span>
                            <Button ref={closeRef} variant="ghost" size="icon" aria-label="Close navigation" onClick={close}>
                                <Icon name="x" className="h-5 w-5" />
                            </Button>
                        </div>
                        <NavBody collapsed={false} onNavigate={close} />
                        <div className="mt-auto border-t border-border p-3">
                            <div className="mb-2 flex items-center">
                                <SessionFooter showName />
                            </div>
                            <Button
                                variant="ghost"
                                size="sm"
                                className="w-full justify-start text-muted-foreground"
                                onClick={() => {
                                    close();
                                    navigate({ to: "/" });
                                }}
                            >
                                <Icon name="logout" className="h-4 w-4" />
                                Exit to landing
                            </Button>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}
