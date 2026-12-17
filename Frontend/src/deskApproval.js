import { sameAccount } from "./deskApi";

const prefix = "[Brief approval] ";
export const approvalMessage = (value) => prefix + JSON.stringify(value);

export function readApprovalMessage(text) {
    if (!text.startsWith(prefix)) return null;
    try {
        const value = JSON.parse(text.slice(prefix.length));
        if (value?.kind === "request" && typeof value.title === "string" &&
            Number.isInteger(value.version) && (typeof value.recipient?.id === "string" && value.recipient.id ||
                typeof value.recipient?.email === "string" && value.recipient.email) &&
            typeof value.note === "string" && (typeof value.snapshot === "string" ||
                typeof value.attachment?.id === "string" && typeof value.attachment?.name === "string")) return value;
        if (value?.kind === "decision" && typeof value.requestId === "string" &&
            ["approved", "changes-requested"].includes(value.status) && typeof value.feedback === "string") return value;
    } catch {
        // Leave malformed approval markers visible as regular Desk messages.
    }
    return null;
}

export function approvalDecision(messages, requestId, recipient) {
    for (const { author, text } of messages) {
        if (!sameAccount(author, recipient)) continue;
        const decision = readApprovalMessage(text);
        if (decision?.kind === "decision" && decision.requestId === requestId) return decision;
    }
    return null;
}

export function approvalStatus(status) {
    return status === "approved" ? "Approved" : status === "changes-requested" ? "Changes requested" : "Awaiting approval";
}
