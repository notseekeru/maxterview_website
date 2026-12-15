export interface RedirectSearch {
    redirect_url?: string;
}

export function parseRedirectSearch(search: Record<string, unknown>): RedirectSearch {
    const wanted = search.redirect_url;
    return typeof wanted === "string" && /^\/(?!\/)/.test(wanted) ? { redirect_url: wanted } : {};
}

export interface UpgradeSearch {
    upgrade?: "pending";
}

export function parseUpgradeSearch(search: Record<string, unknown>): UpgradeSearch {
    return search.upgrade === "pending" ? { upgrade: "pending" } : {};
}

console.assert(parseRedirectSearch({ redirect_url: "//evil.example" }).redirect_url === undefined && parseRedirectSearch({ redirect_url: "/dashboard" }).redirect_url === "/dashboard", "search: redirect_url validation rejected a relative path or accepted a protocol-relative one");
