import { useState } from "react";
import { Link } from "react-router-dom";
import { liveClientNotice } from "./deskApi";

function readDismissal(key) {
    try {
        return localStorage.getItem(key);
    } catch {
        return null;
    }
}

export default function DeskOnlineNotice({ projectId, accountId, workspace, checkedAt }) {
    const key = `briefready:desk-notice:${accountId}:${projectId}`;
    const [dismissed, setDismissed] = useState(() => readDismissal(key));
    const latest = liveClientNotice(workspace?.messages ?? [], checkedAt);
    const noticeId = latest ? `${latest.id}:${latest.time}` : null;

    function dismiss() {
        setDismissed(noticeId);
        try {
            localStorage.setItem(key, noticeId);
        } catch {
            // Keep the dismissal for this visit when browser storage is unavailable.
        }
    }

    return (
        <div className="desk-live-region" role="status" aria-live="polite" aria-atomic="true">
            {latest && dismissed !== noticeId && (
                <div className="desk-live-notice">
                    <span className="desk-live-icon" aria-hidden="true"><i className="bi bi-broadcast" /></span>
                    <div>
                        <strong>{latest.author.name || "Your client"} is online</strong>
                        <p>Available now to discuss this project.</p>
                        <Link to={`/dashboard/desk?project=${encodeURIComponent(projectId)}#desk-messages`} onClick={dismiss}>
                            Open conversation <i className="bi bi-arrow-up-right" aria-hidden="true" />
                        </Link>
                    </div>
                    <button type="button" onClick={dismiss} aria-label="Dismiss online notification">
                        <i className="bi bi-x-lg" aria-hidden="true" />
                    </button>
                </div>
            )}
        </div>
    );
}
