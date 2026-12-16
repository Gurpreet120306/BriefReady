import { useEffect, useState } from "react";
import { resendCooldownMs } from "./ResendCodeButton";

const lifetimeMs = 10 * 60_000;

function readChallenge(key) {
    if (!key) return null;
    try {
        const saved = JSON.parse(localStorage.getItem(key));
        return saved && /^[A-Za-z0-9_-]{43}$/.test(saved.id)
            && Number.isFinite(saved.expiresAt) && saved.expiresAt > Date.now()
            && Number.isFinite(saved.resendAt) ? saved : null;
    } catch {
        return null;
    }
}

export default function useOtpChallenge(scope) {
    const key = scope ? `briefready:otp:${scope}` : "";
    const [stored, setStored] = useState(() => ({ key, value: readChallenge(key) }));
    const value = stored.key === key ? stored.value : readChallenge(key);
    const challenge = value?.id || "";
    const expiresAt = value?.expiresAt;

    useEffect(() => {
        if (!key || !challenge || !expiresAt) return;
        const timer = window.setTimeout(() => {
            try {
                const saved = JSON.parse(localStorage.getItem(key));
                if (saved?.id === challenge) localStorage.removeItem(key);
            } catch {
                // Storage can be unavailable in private browsing.
            }
            setStored((current) => {
                if (current.key === key && current.value && current.value.id !== challenge) return current;
                return { key, value: null };
            });
        }, Math.max(0, expiresAt - Date.now()));
        return () => window.clearTimeout(timer);
    }, [key, challenge, expiresAt]);

    function save(next) {
        if (key) {
            try {
                if (next) localStorage.setItem(key, JSON.stringify(next));
                else {
                    const saved = JSON.parse(localStorage.getItem(key));
                    if (saved?.id === challenge) localStorage.removeItem(key);
                }
            } catch {
                // The current tab can still complete verification.
            }
        }
        setStored({ key, value: next });
    }

    function start(id, email) {
        const now = Date.now();
        save({ id, email, expiresAt: now + lifetimeMs, resendAt: now + resendCooldownMs });
    }

    return {
        challenge,
        email: value?.email,
        resendAt: value?.resendAt,
        start,
        clear: () => save(null),
        rememberResend: (resendAt) => {
            if (value && value.expiresAt > Date.now()) save({ ...value, resendAt });
        },
    };
}
