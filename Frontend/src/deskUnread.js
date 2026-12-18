import { useEffect, useSyncExternalStore } from "react";
import { isPresenceMessage, sameAccount } from "./deskApi";
import { readApprovalMessage } from "./deskApproval";
import { readDeskAttachment } from "./deskAttachments";
import { mentionsMember } from "./deskMentions";

const readReceiptEvent = "briefready:desk-read";

function receiptKey(projectId, user) {
    const account = user.id ?? user.email;
    return account == null ? "" : `briefready-desk-read:${JSON.stringify([account, projectId])}`;
}

export function subscribeDeskReceipts(callback) {
    window.addEventListener("storage", callback);
    window.addEventListener(readReceiptEvent, callback);
    return () => {
        window.removeEventListener("storage", callback);
        window.removeEventListener(readReceiptEvent, callback);
    };
}

export function readDeskReceipt(projectId, user) {
    try {
        const key = receiptKey(projectId, user);
        const value = key ? localStorage.getItem(key) : null;
        const record = value && JSON.parse(value);
        return Array.isArray(record) && typeof record[0] === "string" ? value : null;
    } catch {
        return null;
    }
}

export function markDeskMessageRead(projectId, user, messageId) {
    const key = receiptKey(projectId, user);
    if (!key || !messageId) return;
    try {
        const current = readDeskReceipt(projectId, user);
        const [seenId = "", seenTime = "", individuallyRead] = current ? JSON.parse(current) : [];
        const readIds = new Set(Array.isArray(individuallyRead) ? individuallyRead : []);
        if (readIds.has(messageId)) return;
        readIds.add(messageId);
        localStorage.setItem(key, JSON.stringify([seenId, seenTime, [...readIds]]));
        window.dispatchEvent(new Event(readReceiptEvent));
    } catch {
        // The conversation remains usable without browser storage.
    }
}

function incomingMessages(messages, user) {
    return (messages ?? []).filter(({ author, text }) => !sameAccount(author, user) && !isPresenceMessage(text));
}

export function deskUnreadSummary(messages, user, receipt) {
    const [seenId, seenTime, individuallyRead] = receipt ? JSON.parse(receipt) : [];
    const readIds = new Set(Array.isArray(individuallyRead) ? individuallyRead : []);
    const incoming = incomingMessages(messages, user);
    const lastRead = incoming.findIndex(({ id }) => id === seenId);
    const unread = (lastRead >= 0 ? incoming.slice(lastRead + 1)
        : incoming.filter(({ time }) => !seenTime || !time || Date.parse(time) > Date.parse(seenTime)))
        .filter(({ id }) => !readIds.has(id));
    return {
        count: unread.length,
        firstId: unread[0]?.id,
        messages: unread,
        deliverableUpdates: unread.filter((message) => user.role === "client"
            ? message.deliverableReviewId : user.role === "developer" && message.deliverableDecisionId),
        latest: incoming.at(-1),
        mentioned: unread.some(({ text }) => {
            const approval = readApprovalMessage(text);
            if (approval?.kind === "request") return sameAccount(approval.recipient, user);
            const attachment = readDeskAttachment(text);
            return mentionsMember(attachment?.caption ?? text, user);
        }),
    };
}

export function useConversationUnread(projectId, user, messages, active = false, onlyMessageId = null) {
    const key = receiptKey(projectId, user);
    const receipt = useSyncExternalStore(subscribeDeskReceipts, () => readDeskReceipt(projectId, user));
    const summary = deskUnreadSummary(messages, user, receipt);
    const { count, latest } = summary;
    const latestReceipt = latest ? JSON.stringify([latest.id, latest.time]) : "";
    const canMarkSelected = Boolean(onlyMessageId && summary.messages.some(({ id }) => id === onlyMessageId));

    useEffect(() => {
        if (!active || !key || !latestReceipt || !count || (onlyMessageId && !canMarkSelected)) return;
        function markRead() {
            if (document.hidden) return;
            if (onlyMessageId) {
                markDeskMessageRead(projectId, user, onlyMessageId);
                return;
            }
            try {
                localStorage.setItem(key, latestReceipt);
                window.dispatchEvent(new Event(readReceiptEvent));
            } catch {
                // The conversation remains usable without browser storage.
            }
        }
        markRead();
        document.addEventListener("visibilitychange", markRead);
        return () => document.removeEventListener("visibilitychange", markRead);
    }, [active, key, latestReceipt, count, onlyMessageId, canMarkSelected, projectId, user]);

    return summary;
}
