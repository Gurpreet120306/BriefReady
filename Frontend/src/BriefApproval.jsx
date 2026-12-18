import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "./authContext";
import GuestSignupPrompt from "./GuestSignupPrompt";
import { approvalMessage } from "./deskApproval";
import { deskRequest, readDeskWorkspace, sameAccount } from "./deskApi";
import { uploadDeskFile } from "./deskAttachments";
import { closePopup, dialogDismissal, showDialogFrom } from "./popupMotion";
import { createPdf } from "./projectFileExports";

export default function BriefApproval({ projectId, brief, summary, notify }) {
    const { user } = useAuth();
    const dialog = useRef(null);
    const sending = useRef(false);
    const [reviewers, setReviewers] = useState([]);
    const [selected, setSelected] = useState("");
    const [note, setNote] = useState("");
    const [pending, setPending] = useState("");
    const [error, setError] = useState("");
    const path = `workspace/${encodeURIComponent(projectId)}`;
    const deskUrl = `/dashboard/desk?project=${encodeURIComponent(projectId)}&view=messages`;

    async function open(event) {
        setSelected("");
        setNote("");
        setError("");
        setReviewers([]);
        setPending("loading");
        showDialogFrom(dialog.current, event.currentTarget);
        try {
            const workspace = readDeskWorkspace(await deskRequest(path));
            const people = [...workspace.clients, ...workspace.developers].filter((member) =>
                (member.id || member.email) && !sameAccount(member, user));
            setReviewers(people.filter((member, index) =>
                !people.slice(0, index).some((previous) => sameAccount(previous, member))));
        } catch (failure) {
            setError(failure.message);
        } finally {
            setPending("");
        }
    }

    async function send(event) {
        event.preventDefault();
        const recipient = reviewers.find((member) => (member.id || member.email) === selected);
        if (sending.current || !recipient) return;
        sending.current = true;
        setPending("sending");
        setError("");
        try {
            const title = brief.title || "Project brief";
            const request = {
                kind: "request", title, version: Number(brief.version),
                recipient: { id: recipient.id, email: recipient.email, name: recipient.name },
                note: note.trim(),
            };
            const snapshot = summary?.trim();
            if (!snapshot || !Number.isInteger(request.version) || request.version < 1) throw new Error("Save a brief with content before sending it for approval.");
            let text = approvalMessage({ ...request, snapshot });
            if (text.length > 9500) {
                const label = `Brief for approval · Version ${brief.version}`;
                const pdf = await createPdf({ title, label, sections: [["Brief", snapshot]] });
                const attachment = await uploadDeskFile(projectId, new File([pdf], `brief-v${brief.version}-for-approval.pdf`, { type: "application/pdf" }));
                text = approvalMessage({ ...request, attachment });
            }

            const workspace = readDeskWorkspace(await deskRequest(path));
            if (![...workspace.clients, ...workspace.developers].some((member) => sameAccount(member, recipient))) {
                throw new Error("The reviewer no longer has access to this project.");
            }
            const version = Number(workspace.version);
            if (!Number.isInteger(version) || version < 1) throw new Error("The project version is unavailable. Try again.");
            await deskRequest(`${path}/actions`, { method: "POST", body: { action: "comment", version, target: selected, text } });
            closePopup(dialog.current);
            notify(`Approval requested from ${recipient.name || recipient.email || "the selected reviewer"} in Desk.`);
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
                {pending === "loading" && <p role="status">Loading reviewers…</p>}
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
                <div className="brief-actions">
                    <button type="button" className="button button-secondary" disabled={Boolean(pending)} onClick={() => closePopup(dialog.current)}>Cancel</button>
                    <button type="submit" className="button button-primary" disabled={Boolean(pending) || !selected}>
                        {pending === "sending" ? "Sending…" : "Request approval"}
                    </button>
                </div>
            </form>
        </dialog>
    </>;
}
