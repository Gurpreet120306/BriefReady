import LoadingBook from "./LoadingBook";
import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "./authContext";
import GuestSignupPrompt from "./GuestSignupPrompt";
import { deskRequest, readDeskWorkspace, sameAccount } from "./deskApi";
import { closePopup, dialogDismissal, showDialogFrom } from "./popupMotion";

export default function BriefApproval({ projectId, brief, notify }) {
    const { user } = useAuth();
    const dialog = useRef(null);
    const sending = useRef(false);
    const [reviewers, setReviewers] = useState([]);
    const [selected, setSelected] = useState("");
    const [note, setNote] = useState("");
    const [pending, setPending] = useState("");
    const [error, setError] = useState("");
    const [sentId, setSentId] = useState("");
    const [loadFailed, setLoadFailed] = useState(false);
    const path = `workspace/${encodeURIComponent(projectId)}`;
    const deskUrl = "/dashboard/desk?project=" + encodeURIComponent(projectId);
    const messagesUrl = "/messages?project=" + encodeURIComponent(projectId);

    async function loadReviewers() {
        setLoadFailed(false);
        setError("");
        setReviewers([]);
        setPending("loading");
        try {
            const workspace = readDeskWorkspace(await deskRequest(path));
            const people = [...workspace.clients, ...workspace.developers].filter((member) =>
                member.id && !sameAccount(member, user));
            setReviewers(people.filter((member, index) =>
                !people.slice(0, index).some((previous) => sameAccount(previous, member))));
        } catch (failure) {
            setLoadFailed(true);
            setError(failure.message);
        } finally {
            setPending("");
        }
    }

    function open(event) {
        setSelected("");
        setNote("");
        setSentId("");
        showDialogFrom(dialog.current, event.currentTarget);
        void loadReviewers();
    }

    async function send(event) {
        event.preventDefault();
        const recipient = reviewers.find((member) => member.id === selected);
        if (sending.current || !recipient) return;
        sending.current = true;
        setPending("sending");
        setError("");
        try {
            const result = await deskRequest(`${path}/actions`, {
                method: "POST", body: { action: "approval_request", version: brief.version, target: recipient.id, text: note.trim() },
            });
            setSentId(result.message_id);
            notify(`Approval requested from ${recipient.name || "the selected reviewer"} in Desk.`);
        } catch (failure) {
            setError(failure.message);
        } finally {
            sending.current = false;
            setPending("");
        }
    }

    if (user?.is_guest) return <GuestSignupPrompt title="Sign in to send briefs for approval"
        autoOpen={false} triggerLabel="Send for approval" triggerClassName="button button-secondary"
        triggerContent={<><i className="bi bi-clipboard-check" aria-hidden="true" /> Send for approval</>}>
        Sign in to send a brief to a project member for approval.
    </GuestSignupPrompt>;

    return <>
        <button className="button button-secondary" type="button" onClick={open} aria-haspopup="dialog">
            <i className="bi bi-clipboard-check" aria-hidden="true" /> Send for approval
        </button>
        <dialog ref={dialog} className="brief-share-dialog" aria-labelledby="brief-approval-title" {...dialogDismissal(Boolean(pending))}>
            <form onSubmit={send}>
                <h2 id="brief-approval-title">Send for approval</h2>
                <p>Send a copy of version {brief.version} to a project member in Desk.</p>
                {pending === "loading" && <LoadingBook>Loading reviewers…</LoadingBook>}
                {pending === "sending" && <LoadingBook>Sending approval request…</LoadingBook>}
                {sentId ? <>
                    <p role="status">Approval request is in Desk Messages.</p>
                    <div className="brief-actions">
                        <button type="button" className="button button-secondary" onClick={() => closePopup(dialog.current)}>Close</button>
                        <Link className="button button-primary" to={`${messagesUrl}&message=${encodeURIComponent(sentId)}`}
                            onClick={() => closePopup(dialog.current)}>Open request</Link>
                    </div>
                </> : <>
                <label>Reviewer
                    <select value={selected} required disabled={Boolean(pending) || !reviewers.length}
                        onChange={(event) => { setSelected(event.target.value); setError(""); }}>
                        <option value="">Choose a project member</option>
                        {reviewers.map(({ id, email, name }) => <option key={id || email} value={id || email}>{name || email}</option>)}
                    </select>
                </label>
                {!pending && !error && !reviewers.length && <p>Invite a teammate in <Link to={deskUrl} onClick={() => closePopup(dialog.current)}>Desk</Link> first.</p>}
                <label>Note to reviewer (optional)
                    <textarea rows={3} value={note} maxLength={500} disabled={Boolean(pending)}
                        onChange={(event) => setNote(event.target.value)} data-enter-newline />
                </label>
                {error && <p role="alert">{error}</p>}
                {loadFailed && <button type="button" className="button button-secondary" onClick={loadReviewers}>Retry loading reviewers</button>}
                <div className="brief-actions">
                    <button type="button" className="button button-secondary" disabled={Boolean(pending)} onClick={() => closePopup(dialog.current)}>Cancel</button>
                    <button type="submit" className="button button-primary" disabled={Boolean(pending) || !selected}>
                        {pending === "sending" ? "Sending…" : error && !loadFailed ? "Retry request" : "Request approval"}
                    </button>
                </div>
                </>}
            </form>
        </dialog>
    </>;
}
