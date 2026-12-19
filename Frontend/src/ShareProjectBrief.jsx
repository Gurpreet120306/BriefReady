import LoadingBook from "./LoadingBook";
import { useRef, useState } from "react";
import { closePopup, dialogDismissal, showDialogFrom } from "./popupMotion";

import { useAuth } from "./authContext";
import GuestSignupPrompt from "./GuestSignupPrompt";
import { deskRequest } from "./deskApi";
import { generateProjectDocument } from "./projectDocumentContent";
import { createPdf } from "./projectFileExports";

function encodePdf(pdf) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(",")[1]);
        reader.onerror = () => reject(new Error("The brief PDF could not be read."));
        reader.readAsDataURL(pdf);
    });
}

export default function ShareProjectBrief({ projectId, brief, originalRequest, answers, summary }) {
    const { user } = useAuth();
    const [recipient, setRecipient] = useState("");
    const [greeting, setGreeting] = useState("");
    const [pending, setPending] = useState(false);
    const [feedback, setFeedback] = useState(null);
    const busy = useRef(false);
    const path = `workspace/${encodeURIComponent(projectId)}`;
    const canEmail = Boolean(user?.email && !user.is_guest);
    const dialog = useRef(null);

    async function open(event) {
        setRecipient("");
        setGreeting("");
        setFeedback(null);
        showDialogFrom(dialog.current, event.currentTarget);
        if (!canEmail) return;

        setGreeting(`Hi,\n\nI've attached the project brief for ${brief.title || "your project"}. Please let me know if you have any questions.\n\nThanks!`);
        setPending(true);
        try {
            const draft = await deskRequest(`${path}/email/draft`, { method: "POST" });
            if (draft.message?.trim()) setGreeting(draft.message);
        } catch {
            // Keep the editable starter message if drafting fails.
        } finally {
            setPending(false);
        }
    }

    async function sendEmail(event) {
        event.preventDefault();
        if (busy.current || pending || !canEmail || !recipient.trim() || !greeting.trim()) return;

        busy.current = true;
        setPending(true);
        setFeedback(null);
        try {
            const document = generateProjectDocument("brief", brief, originalRequest, answers, summary);
            const pdf = await createPdf(document);
            if (pdf.size > 3 * 1024 * 1024) throw new Error("The PDF exceeds the 3 MB attachment limit.");
            await deskRequest(`${path}/email`, {
                method: "POST",
                body: {
                    to: recipient.trim(),
                    sender_name: (user.name || "BriefReady member").replace(/[\r\n]/g, " ").slice(0, 100),
                    reply_to: user.email,
                    subject: `Project brief · ${brief.title || "Project"}`.replace(/[\r\n]/g, " ").slice(0, 180),
                    message: greeting.trim(),
                    pdf: await encodePdf(pdf),
                },
            });
            setFeedback({ text: `Email accepted for delivery to ${recipient.trim()}.` });
            setRecipient("");
        } catch (failure) {
            setFeedback({ error: true, text: failure.message || "Could not send the brief email." });
        } finally {
            busy.current = false;
            setPending(false);
        }
    }

    if (user?.is_guest) return <GuestSignupPrompt title="Sign in to share your brief"
        autoOpen={false} triggerLabel="Share brief" triggerClassName="button button-primary project-export-button"
        triggerContent={<><i className="bi bi-send" aria-hidden="true" />
            <span className="expand-button-label" aria-hidden="true">Share</span></>}>
        Sign in to share your brief.
    </GuestSignupPrompt>;

    return <>
        <button type="button" className="button button-primary project-export-button"
            aria-label="Share brief" title="Share brief" onClick={open}>
            <i className="bi bi-send" aria-hidden="true" />
            <span className="expand-button-label" aria-hidden="true">Share</span>
        </button>
        <dialog ref={dialog} className="brief-share-dialog" aria-labelledby="brief-share-title"
            {...dialogDismissal(pending)}>
            <form onSubmit={sendEmail}>
                <h2 id="brief-share-title">Share project brief</h2>
                <p>Email the full project brief as a PDF.</p>
                <label>Recipient email
                    <input type="email" required maxLength={254} value={recipient} disabled={pending || !canEmail}
                        placeholder="recipient@example.com" onChange={(event) => setRecipient(event.target.value)} />
                </label>
                <label>Greeting or message
                    <textarea required rows={5} maxLength={10000} value={greeting} disabled={pending || !canEmail}
                        onChange={(event) => setGreeting(event.target.value)} data-enter-newline />
                </label>
                {canEmail ? <p>Replies go to {user.email}.</p> : <p>Sign in with a full account to send email.</p>}
                {pending && <LoadingBook>Please wait…</LoadingBook>}
                {feedback && <p role={feedback.error ? "alert" : "status"}>{feedback.text}</p>}
                <div className="brief-actions">
                    <button type="button" className="button button-secondary" disabled={pending}
                        onClick={() => closePopup(dialog.current)}>Close</button>
                    <button type="submit" className="button button-primary"
                        disabled={pending || !canEmail || !recipient.trim() || !greeting.trim()}>Send email</button>
                </div>
            </form>
        </dialog>
    </>;
}
