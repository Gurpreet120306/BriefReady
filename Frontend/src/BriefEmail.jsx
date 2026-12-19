import { BookFlipIcon } from "./LoadingBook";
import { useRef, useState } from "react";
import { useAuth } from "./authContext";
import { deskRequest } from "./deskApi";
import { closePopup, dialogDismissal, showDialogFrom } from "./popupMotion";
import { generateProjectDocument } from "./projectDocumentContent";
import { createPdf } from "./projectFileExports";
import GuestSignupPrompt from "./GuestSignupPrompt";

function encodePdf(pdf) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(",")[1]);
        reader.onerror = () => reject(new Error("The brief PDF could not be read."));
        reader.readAsDataURL(pdf);
    });
}

export default function BriefEmail({ projectId, brief, originalRequest, answers, summary }) {
    const { user } = useAuth();
    const dialog = useRef(null);
    const sending = useRef(false);
    const [contacts, setContacts] = useState(null);
    const [draft, setDraft] = useState(null);
    const [pending, setPending] = useState(false);
    const [error, setError] = useState("");
    const [status, setStatus] = useState("");

    function open(event) {
        setContacts((current) => current ?? {
            sender_name: user?.name || [user?.first_name, user?.last_name].filter(Boolean).join(" "),
            reply_to: user?.email || "",
            recipient_name: "",
            to: "",
        });
        setDraft(null);
        setStatus("");
        setError("");
        showDialogFrom(dialog.current, event.currentTarget);
    }

    function prepare(event) {
        event.preventDefault();
        const clean = Object.fromEntries(Object.entries(contacts).map(([key, value]) => [key, value.trim()]));
        if (Object.values(clean).some((value) => !value)) {
            setError("Enter both names and email addresses.");
            return;
        }
        setError("");
        setDraft({
            ...clean,
            subject: `Project brief for review | ${brief.title || "Your project"}`.slice(0, 180),
            message: `Hi ${clean.recipient_name},\n\nI've attached the project brief for ${brief.title || "your project"}. Please review the proposed scope, deliverables, and any open decisions. Let me know what you'd like to clarify or change before we move forward.\n\nBest,\n${clean.sender_name}`,
            document: generateProjectDocument("brief", brief, originalRequest, answers, summary),
        });
    }

    async function send(event) {
        event.preventDefault();
        if (sending.current || user?.is_guest) return;
        sending.current = true;
        setPending(true);
        setError("");
        try {
            const pdf = await createPdf(draft.document);
            if (pdf.size > 3 * 1024 * 1024) throw new Error("The PDF exceeds the 3 MB attachment limit.");
            const { to, recipient_name, sender_name, reply_to, subject, message } = draft;
            await deskRequest(`workspace/${encodeURIComponent(projectId)}/email`, {
                method: "POST", body: { to, recipient_name, sender_name, reply_to, subject, message, pdf: await encodePdf(pdf) },
            });
            setDraft(null);
            setStatus(`Brief email accepted for delivery to ${draft.to}.`);
        } catch (failure) {
            setError(failure.message || "Could not send the brief email.");
        } finally {
            sending.current = false;
            setPending(false);
        }
    }

    if (user?.is_guest) return <GuestSignupPrompt title="Sign in to email your brief"
        autoOpen={false} triggerLabel="Email brief" triggerClassName="button button-primary project-export-button"
        triggerContent={<><i className="bi bi-envelope" aria-hidden="true" />
            <span className="expand-button-label" aria-hidden="true">Email</span></>}>
        Sign in to share the brief by email.
    </GuestSignupPrompt>;

    const fields = [
        ["sender_name", "Your name", "text"], ["reply_to", "Your reply email", "email"],
        ["recipient_name", "Client name", "text"], ["to", "Client email", "email"],
    ];
    return <>
        <button type="button" className="button button-primary project-export-button" aria-label="Email brief" title="Email brief" onClick={open}>
            <i className="bi bi-envelope" aria-hidden="true" /><span className="expand-button-label" aria-hidden="true">Email</span>
        </button>
        <dialog ref={dialog} className="brief-share-dialog brief-email-dialog" aria-labelledby="brief-email-title" {...dialogDismissal(pending)}>
            <form onSubmit={draft ? send : status ? (event) => event.preventDefault() : prepare}>
                <h2 id="brief-email-title">Email the project brief</h2>
                {status ? <p role="status">{status}</p> : draft ? <>
                    <p>From {draft.sender_name} via BriefReady · Replies to {draft.reply_to}</p>
                    <p>To {draft.recipient_name} &lt;{draft.to}&gt;</p>
                    <label>Subject<input required maxLength={180} value={draft.subject} disabled={pending}
                        onChange={(event) => setDraft({ ...draft, subject: event.target.value })} /></label>
                    <label>Message<textarea required rows={8} maxLength={10000} value={draft.message} disabled={pending}
                        onChange={(event) => setDraft({ ...draft, message: event.target.value })} data-enter-newline /></label>
                    <p><i className="bi bi-paperclip" aria-hidden="true" /> {draft.document.filename}.pdf</p>
                </> : contacts && <>
                    <p>Enter your contact details and the client’s. You can edit the draft before sending.</p>
                    {fields.map(([key, label, type]) => <label key={key}>{label}
                        <input required type={type} maxLength={type === "email" ? 254 : 100}
                            value={contacts[key]} onChange={(event) => setContacts({ ...contacts, [key]: event.target.value })} />
                    </label>)}
                </>}
                {error && <p role="alert">{error}</p>}
                <div className="brief-actions">
                    <button type="button" className="button button-secondary" disabled={pending}
                        onClick={() => closePopup(dialog.current)}>Close</button>
                    {draft && <button type="button" className="button button-secondary" disabled={pending}
                        onClick={() => { setDraft(null); setError(""); }}>Edit contacts</button>}
                    {!status && <button type="submit" className="button button-primary" disabled={pending}>
                        {pending && <BookFlipIcon />}{pending ? "Sending…" : draft ? "Send email" : "Review email"}
                    </button>}
                </div>
            </form>
        </dialog>
    </>;
}
