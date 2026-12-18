import { useSyncExternalStore } from "react";

const profileEvent = "briefready:profile-details";
const blankProfile = { displayName: "", username: "", dateOfBirth: "", organization: "", bio: "", photo: "", contactEmail: "", phone: "", whatsapp: "", title: "", timezone: "", workStart: "", workEnd: "" };
const photoPattern = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

export function profileStorageKey(user) {
    if (user === null) return "briefready-profile:guest";
    const account = user?.id ?? user?.email;
    return account == null ? null : `briefready-profile:account:${encodeURIComponent(account)}`;
}

function subscribe(listener) {
    window.addEventListener(profileEvent, listener);
    window.addEventListener("storage", listener);
    return () => {
        window.removeEventListener(profileEvent, listener);
        window.removeEventListener("storage", listener);
    };
}

export function useProfileDetails(key) {
    const snapshot = useSyncExternalStore(subscribe, () => {
        try {
            return key ? localStorage.getItem(key) : null;
        } catch {
            return null;
        }
    }, () => null);

    try {
        const saved = JSON.parse(snapshot);
        const profile = Object.fromEntries(Object.entries(blankProfile).map(([field, fallback]) => [
            field, typeof saved?.[field] === "string" ? saved[field] : fallback,
        ]));
        if (!photoPattern.test(profile.photo)) profile.photo = "";
        return profile;
    } catch {
        return blankProfile;
    }
}

export function saveProfileDetails(key, details) {
    if (!key) throw new Error("The profile is unavailable.");
    localStorage.setItem(key, JSON.stringify(details));
    window.dispatchEvent(new Event(profileEvent));
}

export async function prepareProfilePhoto(file) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 8 * 1024 * 1024) {
        throw new Error("Choose a JPG, PNG, or WebP image up to 8 MB.");
    }

    const bitmap = await createImageBitmap(file);
    try {
        const canvas = document.createElement("canvas");
        canvas.width = 256;
        canvas.height = 256;
        const size = Math.min(bitmap.width, bitmap.height);
        canvas.getContext("2d").drawImage(bitmap, (bitmap.width - size) / 2, (bitmap.height - size) / 2,
            size, size, 0, 0, canvas.width, canvas.height);
        return canvas.toDataURL("image/webp", 0.85);
    } finally {
        bitmap.close();
    }
}
