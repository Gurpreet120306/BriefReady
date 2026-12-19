import { useEffect, useState, useSyncExternalStore } from "react";
import { deskRequest, isPresenceMessage, listDeskProjects, readDeskWorkspace } from "./deskApi";
import { deskUnreadSummary, readDeskReceipt, subscribeDeskReceipts } from "./deskUnread";

const emptyInbox = { entries: [], direct: [], ready: false, error: "" };

async function loadDirectConversations(signal) {
    const threads = new Map();
    let page = 1;
    while (!signal.aborted) {
        const { items, has_more } = await deskRequest(`messages?page=${page}`, { signal });
        const previousSize = threads.size;
        for (const { peer, latest } of items) {
            if (peer?.id != null && latest) threads.set(String(peer.id), latest);
        }
        if (!has_more || !items.length || threads.size === previousSize) break;
        page += 1;
    }
    return [...threads];
}

export function directReceiptMessage(message) {
    return { id: String(message.id), author: { id: String(message.sender_id) }, time: message.sent_at, text: message.text };
}

export function useMessagingInbox(user, liveDesk) {
    const accountId = user?.is_guest ? null : user?.id ?? user?.email;
    const [inbox, setInbox] = useState(emptyInbox);
    useEffect(() => {
        if (accountId == null) return;
        const controller = new AbortController();
        const { signal } = controller;
        let timer;
        let loading = false;

        async function load() {
            if (loading || document.hidden || signal.aborted) return;
            window.clearTimeout(timer);
            loading = true;
            const directLoad = loadDirectConversations(signal).then((direct) => {
                if (!signal.aborted) setInbox((previous) => ({
                    ...(previous.accountId === accountId ? previous : emptyInbox),
                    accountId, direct,
                }));
            }).catch(() => {});
            try {
                const projects = await listDeskProjects(signal);
                const entries = [];
                for (let index = 0; index < projects.length && !signal.aborted; index += 6) {
                    const batch = projects.slice(index, index + 6);
                    const snapshots = await Promise.allSettled(batch.map(({ id }) =>
                        deskRequest(`workspace/${encodeURIComponent(id)}`, { signal })));
                    batch.forEach((project, offset) => {
                        const result = snapshots[offset];
                        const workspace = result.status === "fulfilled" ? readDeskWorkspace(result.value) : null;
                        const messages = workspace?.messages.filter(({ text }) => !isPresenceMessage(text)) ?? [];
                        entries.push({ project, workspace, messages, unavailable: !workspace, checkedAt: Date.now() });
                    });
                }
                if (!signal.aborted) setInbox((previous) => ({
                    ...(previous.accountId === accountId ? previous : emptyInbox),
                    accountId, entries, ready: true, error: "",
                }));
            } catch {
                if (!signal.aborted) setInbox((previous) => ({
                    ...(previous.accountId === accountId ? previous : emptyInbox),
                    accountId, ready: true, error: "Could not load your conversations.",
                }));
            } finally {
                await directLoad;
                loading = false;
                if (!signal.aborted) timer = window.setTimeout(load, 20000);
            }
        }

        void load();
        document.addEventListener("visibilitychange", load);
        return () => {
            controller.abort();
            window.clearTimeout(timer);
            document.removeEventListener("visibilitychange", load);
        };
    }, [accountId]);

    const snapshot = inbox.accountId === accountId ? inbox : emptyInbox;
    const receipts = JSON.parse(useSyncExternalStore(subscribeDeskReceipts, () => JSON.stringify({
        projects: snapshot.entries.map(({ project }) => readDeskReceipt(String(project.id), user)),
        direct: snapshot.direct.map(([id]) => readDeskReceipt(`direct:${id}`, user)),
    })));
    const entries = snapshot.entries.map((entry, index) => {
        const { project } = entry;
        const live = liveDesk.projectId === String(project.id) && liveDesk.checkedAt >= entry.checkedAt
            ? liveDesk.workspace : null;
        const messages = live?.messages.filter(({ text }) => !isPresenceMessage(text)) ?? entry.messages;
        const latest = messages.at(-1);
        const unread = deskUnreadSummary(messages, user, receipts.projects[index]);
        return { ...entry, workspace: live ?? entry.workspace, messages, latest, unread };
    }).sort((a, b) => (Date.parse(b.latest?.time || b.project.updated_at) || 0)
        - (Date.parse(a.latest?.time || a.project.updated_at) || 0));
    const total = entries.reduce((count, entry) => count + entry.unread.count, 0);
    const directUnread = snapshot.direct.reduce((count, [, latest], index) =>
        count + deskUnreadSummary([directReceiptMessage(latest)], user, receipts.direct[index]).count, 0);
    return { ...snapshot, entries, total, directUnread };
}
