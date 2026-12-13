import { useEffect, useState } from "react";
import { accountRequest } from "./accountApi";

const guest = "briefready-profile:guest";
const prefix = "briefready-profile:account:";
const eventName = "briefready:profile-details";
const blank = { displayName: "", dateOfBirth: "", organization: "", bio: "", photo: "" };
const pending = new Map();

export function profileStorageKey(user) {
    if (user === null) return guest;
    return user?.id ? prefix + encodeURIComponent(user.id) : null;
}

function localProfile(key) {
    try {
        const raw = JSON.parse(localStorage.getItem(key));
        if (!raw) return null;
        const value = Object.fromEntries(Object.keys(blank).map(k => [k, typeof raw[k] === "string" ? raw[k] : ""]));
        if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(value.photo)) value.photo = "";
        return value;
    } catch { return null; }
}

function requestProfile(key, body) {
    return accountRequest(key.slice(prefix.length), "profile", body);
}

function load(key) {
    if (!pending.has(key)) {
        const task = requestProfile(key).then(data => {
            const legacy = data.details ? null : localProfile(key);
            return { ...blank, ...(data.details || legacy), version: data.version, legacy: Boolean(legacy), key };
        }).finally(() => { if (pending.get(key) === task) pending.delete(key); });
        pending.set(key, task);
    }
    return pending.get(key);
}

export function useProfileDetails(key) {
    const [profile, setProfile] = useState(null);
    useEffect(() => {
        if (!key) return;
        let generation = 0;
        function refresh() {
            const token = ++generation;
            if (key === guest) {
                setProfile({ ...blank, ...localProfile(key), key });
                return;
            }
            load(key).then(value => {
                if (token === generation) setProfile(value);
            }).catch(error => {
                if (token === generation) setProfile(previous =>
                    previous?.key === key && !previous.error ? previous : { ...blank, key, error: error.message });
            });
        }
        function changed(event) {
            if (event.detail.key !== key) return;
            generation++;
            setProfile(event.detail);
        }
        refresh();
        window.addEventListener(eventName, changed);
        window.addEventListener("focus", refresh);
        return () => {
            generation++;
            window.removeEventListener(eventName, changed);
            window.removeEventListener("focus", refresh);
        };
    }, [key]);
    return profile?.key === key && profile ? profile : { ...blank, loading: Boolean(key) };
}

export async function saveProfileDetails(key, draft) {
    if (!key) throw new Error("The profile is unavailable.");
    const details = Object.fromEntries(Object.keys(blank).map(field => [field, draft[field]]));
    let version = draft.version;
    if (key === guest) {
        localStorage.setItem(key, JSON.stringify(details));
    } else {
        const result = await requestProfile(key, { version, details });
        version = result.version;
        pending.delete(key);
        try { localStorage.removeItem(key); } catch { /* The account copy is saved. */ }
    }
    window.dispatchEvent(new CustomEvent(eventName, { detail: { ...details, key, version } }));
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
