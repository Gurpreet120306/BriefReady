import { useSyncExternalStore } from "react";

const eventName = "briefready:availability";
const sessionModes = new Map();
export const availabilityModes = [
    { id: "available", label: "Available", icon: "chat-fill" },
    { id: "focus", label: "Focus", icon: "bullseye" },
    { id: "dnd", label: "Do not disturb", icon: "bell-slash-fill" },
];

function keyFor(accountId) {
    return `briefready-availability:${encodeURIComponent(accountId)}`;
}

function subscribe(listener) {
    window.addEventListener(eventName, listener);
    window.addEventListener("storage", listener);
    return () => {
        window.removeEventListener(eventName, listener);
        window.removeEventListener("storage", listener);
    };
}

function readAvailability(accountId) {
    if (!accountId) return "available";
    if (sessionModes.has(accountId)) return sessionModes.get(accountId);
    try {
        const mode = localStorage.getItem(keyFor(accountId));
        return availabilityModes.some(({ id }) => id === mode) ? mode : "available";
    } catch {
        return sessionModes.get(accountId) ?? "available";
    }
}

export function useAvailability(accountId) {
    return useSyncExternalStore(subscribe, () => readAvailability(accountId), () => "available");
}

export function saveAvailability(accountId, mode) {
    if (!accountId || !availabilityModes.some(({ id }) => id === mode)) return;
    try {
        localStorage.setItem(keyFor(accountId), mode);
        sessionModes.delete(accountId);
    } catch {
        sessionModes.set(accountId, mode);
    }
    window.dispatchEvent(new Event(eventName));
}
