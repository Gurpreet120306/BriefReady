const key = "briefready:sign-in-invitation";

export function rememberInvitation(destination) {
    if (!destination?.startsWith("/dashboard/desk?invite=")) return;
    try { sessionStorage.setItem(key, JSON.stringify({ destination, expires: Date.now() + 15 * 60 * 1000 })); }
    catch { /* The invitation can still be reopened from its original link. */ }
}

export function pendingInvitation(clear = false) {
    try {
        const entry = JSON.parse(sessionStorage.getItem(key) || "null");
        if (clear || entry?.expires <= Date.now()) sessionStorage.removeItem(key);
        if (entry?.expires > Date.now() && /^\/dashboard\/desk\?invite=[\w.%-]+$/.test(entry.destination)) return entry.destination;
    } catch { /* The invitation can still be reopened from its original link. */ }
    return "";
}
