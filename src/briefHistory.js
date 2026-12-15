import { useLocation, useMatch } from "react-router-dom";

export function useBriefId() {
    const pathMatch = useMatch("/dashboard/:briefId");
    const workspaceMatch = useMatch("/dashboard");
    const deskMatch = useMatch("/dashboard/desk");
    const { search, state } = useLocation();
    if (deskMatch || (!pathMatch && !workspaceMatch)) return undefined;

    const query = new URLSearchParams(search);
    const id = query.get("id") || query.get("briefId") || pathMatch?.params.briefId || state?.briefId || state?.brief?.id;
    return id == null ? undefined : String(id);
}

export function getBriefHistoryKey(user) {
    if (user === null) return "briefready-brief-history:guest";

    const account = user?.id ?? user?.email;
    return account == null ? null : `briefready-brief-history:account:${account}`;
}

export function readBriefHistory(storageKey) {
    if (!storageKey) return [];
    try {
        const entries = JSON.parse(localStorage.getItem(storageKey) || "[]");
        if (!Array.isArray(entries)) return [];
        return entries.filter((entry) => (
            typeof entry?.id === "string" && (entry.removed === true || typeof entry.title === "string")
        ));
    } catch {
        return [];
    }
}
