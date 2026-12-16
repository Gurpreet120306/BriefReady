import { useEffect, useState } from "react";
import { authRequest } from "./authApi";

export const resendCooldownMs = 60_000;

function secondsUntil(deadline) {
    return Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
}

export default function ResendCodeButton({
    challengeId, path, pending, setPending, successMessage, initialDeadline, onDeadlineChange,
}) {
    const [deadline, setDeadline] = useState(() => initialDeadline ?? Date.now() + resendCooldownMs);
    const [seconds, setSeconds] = useState(() => secondsUntil(deadline));
    const [notice, setNotice] = useState("");
    const [error, setError] = useState("");

    useEffect(() => {
        function tick() {
            setSeconds(secondsUntil(deadline));
        }

        tick();
        const timer = window.setInterval(tick, 1000);
        return () => window.clearInterval(timer);
    }, [deadline]);

    async function resend() {
        if (pending || Date.now() < deadline) return;
        setPending(true);
        setNotice("");
        setError("");
        onDeadlineChange?.(Date.now() + resendCooldownMs);

        try {
            await authRequest(path, { challenge_id: challengeId });
            setNotice(successMessage);
        } catch (error) {
            setError(error.message || "Could not request another code.");
        } finally {
            const nextDeadline = Date.now() + resendCooldownMs;
            setDeadline(nextDeadline);
            setSeconds(secondsUntil(nextDeadline));
            onDeadlineChange?.(nextDeadline);
            setPending(false);
        }
    }

    return (
        <>
            <button type="button" className="google-button"
                onClick={resend} disabled={pending || seconds > 0}>
                {seconds > 0 ? `Resend code in ${seconds}s` : "Resend verification code"}
            </button>
            {notice && <small className="field-hint" role="status">{notice}</small>}
            {error && <p className="field-error" role="alert">{error}</p>}
        </>
    );
}
