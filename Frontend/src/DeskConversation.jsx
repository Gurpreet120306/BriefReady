import { BookFlipIcon } from "./LoadingBook";
import DeleteButton from "./DeleteButton";
import { useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { approvalDecision, approvalMessage, approvalStatus, readApprovalMessage } from "./deskApproval";
import { uploadDeskFile, readDeskAttachment, downloadDeskFile, MAX_DESK_FILE } from "./deskAttachments";
import { deskRequest, readDeskWorkspace, presenceHeartbeat, sameAccount } from "./deskApi";
import { mentionHandle, splitMentions } from "./deskMentions";
import { ClientIdentity, MemberAvatar, MessageTime } from "./DeskPeople";
import { useConversationUnread } from "./deskUnread";
import { useDeskLive } from "./useDeskLive";
import "./Desk.css";

function Icon({ name }) {
    return <i className={`bi bi-${name}`} aria-hidden="true" />;
}

export default function DeskConversation({ projectId, user, liveDesk, title, active = true, targetMessageId, readOnlyTarget, jumpToTarget, fullPage = false }) {
    const other = useDeskLive(!active || projectId === liveDesk.projectId ? null : projectId, String(user.id ?? user.email ?? ""));
    const { workspace, error, refresh, checkedAt } = projectId === liveDesk.projectId ? liveDesk : other;
    const [draft, setDraft] = useState("");
    const [mention, setMention] = useState(null);
    const composer = useRef(null);
    const mentionOptions = useRef(null);
    const [attachment, setAttachment] = useState(null);
    const [uploaded, setUploaded] = useState(null);
    const [pending, setPending] = useState(false);
    const [failure, setFailure] = useState("");
    const busy = useRef(false);
    const version = Number(workspace?.version);
    const canSend = !error && Number.isInteger(version) && version >= 1;
    const messages = workspace?.messages ?? [];
    const unread = useConversationUnread(projectId, user, messages, active, readOnlyTarget ? targetMessageId : null);
    const teammates = [...(workspace?.clients ?? []), ...(workspace?.developers ?? [])]
        .filter((member) => !sameAccount(member, user));
    const handles = new Map(teammates.map((member) => [mentionHandle(member), member]).filter(([handle]) => handle));
    const suggestions = mention ? [...handles].filter(([handle, member]) =>
        handle.toLowerCase().startsWith(mention.query) || member.name.toLowerCase().includes(mention.query)).slice(0, 5) : [];

    function updateMention(field) {
        const caret = field.selectionStart;
        const match = /(?:^|\s)@([\w.+@-]*)$/.exec(field.value.slice(0, caret));
        setMention(match ? { start: caret - match[1].length - 1, caret, query: match[1].toLowerCase() } : null);
    }

    function insertMention(handle) {
        const rest = draft.slice(mention.caret).replace(/^[\w.+@-]*/, "");
        const token = `@${handle} `;
        const nextDraft = draft.slice(0, mention.start) + token + rest.replace(/^[ \t]+/, "");
        if (nextDraft.length > (attachment ? 9000 : 10000)) return;
        setDraft(nextDraft);
        setMention(null);
        requestAnimationFrame(() => {
            composer.current?.focus();
            const caret = mention.start + token.length;
            composer.current?.setSelectionRange(caret, caret);
        });
    }

    async function send(event) {
        event.preventDefault();
        if (busy.current || !canSend || (!draft.trim() && !attachment)) return;
        busy.current = true;
        setPending(true);
        setFailure("");
        try {
            let file = uploaded;
            if (attachment && !file) {
                file = await uploadDeskFile(projectId, attachment);
                setUploaded(file);
            }
            const text = file ? `[Desk attachment] ${JSON.stringify({ ...file, caption: draft.trim() })}` : draft.trim();
            const latest = file ? await refresh() : null;
            await deskRequest(`workspace/${encodeURIComponent(projectId)}/actions`, {
                method: "POST", body: { action: "comment", text, version: latest?.version ?? version },
            });
            setDraft("");
            setMention(null);
            setAttachment(null);
            setUploaded(null);
        } catch (error) {
            setFailure(error.message);
        } finally {
            await refresh();
            busy.current = false;
            setPending(false);
        }
    }

    return <>
        {fullPage ? <header className="message-project-heading">
            <MemberAvatar member={{ name: title || "Project conversation" }} />
            <div><strong>{title || "Project conversation"}</strong><small>Project chat</small></div>
            <Link className="button button-secondary" to={"/dashboard/" + encodeURIComponent(projectId)} aria-label="Open project brief" title="Open project brief">
                <Icon name="box-arrow-up-right" />
            </Link>
        </header> : <div className="desk-conversation-heading"><strong>{title || "Project conversation"}</strong>
            <ClientIdentity workspace={workspace} checkedAt={checkedAt} />
            <small>Shared with this project’s members.</small>
        </div>}
        {(error || failure) && <p className="desk-error" role="alert">{failure || error}</p>}
        <DeskMessages projectId={projectId} targetMessageId={targetMessageId} jumpToTarget={jumpToTarget} messages={messages.filter(({ text }) => text !== presenceHeartbeat)}
            user={user} ready={Boolean(workspace)} active={active} firstUnreadId={unread.firstId} refresh={refresh} />
        <form className="desk-compose" onSubmit={send}>
            <label className={fullPage ? "visually-hidden" : undefined} htmlFor="desk-message">Message</label>
            <div className="desk-composer-field">
            <textarea ref={composer} id="desk-message" value={draft} onChange={(event) => {
                setDraft(event.target.value);
                updateMention(event.target);
            }} onSelect={(event) => updateMention(event.target)} onKeyDown={(event) => {
                if (!suggestions.length) return;
                if (event.key === "ArrowDown") {
                    event.preventDefault();
                    mentionOptions.current?.querySelector("button")?.focus();
                } else if (event.key === "Escape") {
                    event.preventDefault();
                    setMention(null);
                }
            }} aria-describedby="desk-mention-hint"
                placeholder="Write an update or type @ to mention someone…" rows={3} maxLength={attachment ? 9000 : 10000} disabled={!canSend || pending} enterKeyHint="send" />
            <span id="desk-mention-hint" className="visually-hidden">Enter sends. Shift+Enter adds a new line. Type @ and press Down Arrow to choose a teammate.</span>
            {suggestions.length > 0 && <div ref={mentionOptions} className="desk-mention-options" role="group" aria-label="Mention a teammate"
                onKeyDown={(event) => {
                    if (event.key !== "Escape") return;
                    event.preventDefault();
                    setMention(null);
                    composer.current?.focus();
                }}>
                {suggestions.map(([handle, member]) => <button type="button" key={handle} onClick={() => insertMention(handle)}>
                    <strong>{member.name || handle}</strong> <small>@{handle}</small>
                </button>)}
            </div>}
            <div className="desk-attachment-controls">
                <label className="desk-file-trigger button button-secondary" htmlFor="desk-file" title="Attach a picture or file up to 10 MB">
                    <Icon name="paperclip" /> Attach file
                </label>
                <input id="desk-file" type="file" className="visually-hidden" disabled={pending} onChange={(event) => {
                    const file = event.target.files[0];
                    event.target.value = "";
                    if (!file) return;
                    if (file.size > MAX_DESK_FILE) {
                        setFailure("Choose a file of 10 MB or less.");
                        return;
                    }
                    setFailure("");
                    setUploaded(null);
                    setAttachment(file);
                }} />
                <label className="visually-hidden" htmlFor="desk-brief-attachment">Attach a project document</label>
                <select id="desk-brief-attachment" disabled={pending} value={typeof attachment === "string" ? attachment : ""}
                    onChange={(event) => {
                        setUploaded(null);
                        setAttachment(event.target.value || null);
                    }}>
                    <option value="">Attach brief or SRS</option>
                    <option value="brief">Project brief</option>
                    <option value="srs">SRS</option>
                </select>
                {attachment && <div className="desk-attachment-chip">{typeof attachment === "string" ? attachment === "brief" ? "Project brief PDF" : "SRS PDF" : attachment.name}
                    {" "}<DeleteButton reveal label="Remove message attachment" disabled={pending}
                        onClick={() => { setAttachment(null); setUploaded(null); }} />
                </div>}
                {fullPage && <button type="submit" className="button button-primary message-send"
                    aria-label={pending ? "Sending…" : "Send message"} title="Send message"
                    disabled={!canSend || pending || (!draft.trim() && !attachment)}><Icon name="send" /></button>}
            </div>
            </div>
            {!fullPage && <button type="submit" className="button button-primary" disabled={!canSend || pending || (!draft.trim() && !attachment)}>
                {pending ? <BookFlipIcon /> : <Icon name="send" />} {pending ? "Sending…" : "Send message"}
            </button>}
        </form>
    </>;
}

function DeskMessages({ projectId, messages, user, ready, active, firstUnreadId, targetMessageId, refresh, jumpToTarget }) {
    const log = useRef(null);
    const nearBottom = useRef(true);
    const opened = useRef(false);
    const lastDisplayed = useRef(null);
    const scrolledTarget = useRef(null);
    const latest = messages.at(-1);
    const latestId = latest?.id;
    const latestIsOwn = Boolean(latest && sameAccount(latest.author, user));

    useLayoutEffect(() => {
        const panel = log.current;
        if (!active || !ready) {
            opened.current = false;
            scrolledTarget.current = null;
            return;
        }
        if (!panel) return;

        if (targetMessageId && scrolledTarget.current !== targetMessageId) {
            const target = Array.from(panel.children).find((row) => row.dataset.messageId === targetMessageId);
            if (target) {
                if (jumpToTarget) {
                    target.scrollIntoView({ block: "center" });
                    target.focus({ preventScroll: true });
                } else {
                    panel.scrollTop += target.getBoundingClientRect().top - panel.getBoundingClientRect().top - 8;
                }
                opened.current = true;
                scrolledTarget.current = targetMessageId;
                lastDisplayed.current = latestId;
                return;
            }
        }
        if (!opened.current) {
            opened.current = true;
            const firstUnread = firstUnreadId && Array.from(panel.children)
                .find((message) => message.dataset.messageId === firstUnreadId);
            if (firstUnread) {
                panel.scrollTop += firstUnread.getBoundingClientRect().top - panel.getBoundingClientRect().top - 8;
            } else {
                panel.scrollTop = panel.scrollHeight;
            }
        } else if (latestId !== lastDisplayed.current && (nearBottom.current || latestIsOwn)) {
            panel.scrollTop = panel.scrollHeight;
        }
        lastDisplayed.current = latestId;
    }, [active, firstUnreadId, latestId, latestIsOwn, ready, targetMessageId, jumpToTarget]);

    return (
        <div className="desk-message-log" role="log" aria-label="Project conversation" tabIndex={0} ref={log}
            onScroll={(event) => {
                const panel = event.currentTarget;
                nearBottom.current = panel.scrollHeight - panel.scrollTop - panel.clientHeight < 60;
            }}>
            {messages.length ? messages.map((message) => (
                <div className={`desk-message${sameAccount(message.author, user) ? " desk-message-own" : ""}`}
                    key={message.id} data-message-id={message.id} data-jump-target={message.id === targetMessageId || undefined}
                    tabIndex={jumpToTarget && message.id === targetMessageId ? -1 : undefined}>
                    <div><strong>{sameAccount(message.author, user) ? "You" : message.author.name || message.author.email || "Project member"}</strong><MessageTime value={message.time} /></div>
                    <DeskMessageContent projectId={projectId} message={message} messages={messages} user={user} refresh={refresh} />
                </div>
            )) : <p className="desk-empty">{ready ? "No messages yet. Start the conversation below." : "Project messages will appear here when the workspace loads."}</p>}
        </div>
    );
}

function MessageText({ text }) {
    return <p>{splitMentions(text).map((part, index) => index % 2 === 1
        ? <mark className="desk-mention" key={index}>{part}</mark> : part)}</p>;
}

function DeskMessageContent({ projectId, message, messages, user, refresh }) {
    const { text } = message;
    const attachment = readDeskAttachment(text);
    const approval = readApprovalMessage(text);
    const [error, setError] = useState("");
    if (message.deliverableDecisionId) return <>
        <MessageText text={text} />
        {user.role === "developer" && <Link className="button button-secondary"
            to={`/dashboard/desk?project=${encodeURIComponent(projectId)}&view=todo&deliverable=${encodeURIComponent(message.deliverableDecisionId)}`}>
            Open deliverable
        </Link>}
    </>;
    if (message.deliverableReviewId) return <>
        <MessageText text={text} />
        {user.role === "client" && <Link className="button button-secondary"
            to={`/dashboard/desk?project=${encodeURIComponent(projectId)}&view=todo&review=${encodeURIComponent(message.deliverableReviewId)}`}>
            Open deliverable for review
        </Link>}
    </>;
    if (approval?.kind === "request") return <DeskApprovalCard projectId={projectId}
        requestId={message.id} approval={approval} messages={messages} user={user} refresh={refresh} />;
    if (approval?.kind === "decision") {
        const request = messages.find(({ id }) => id === approval.requestId);
        const original = request && readApprovalMessage(request.text);
        if (original?.kind === "request" && sameAccount(message.author, original.recipient)) return <>
            <p><strong>{approvalStatus(approval.status)}</strong> · {original.title} · Version {original.version}</p>
            {approval.feedback && <MessageText text={approval.feedback} />}
        </>;
    }
    if (!attachment) return <MessageText text={text.replace(/^\[Desk availability\] /, "")} />;
    return <>
        {attachment.caption && <MessageText text={attachment.caption} />}
        <button type="button" className="desk-profile-link" onClick={async () => {
            try {
                await downloadDeskFile(projectId, attachment);
            } catch {
                setError("Could not download the attachment.");
            }
        }}><Icon name="paperclip" /> {attachment.name}</button>
        {error && <p role="alert">{error}</p>}
    </>;
}

function DeskApprovalCard({ projectId, requestId, approval, messages, user, refresh }) {
    const [feedback, setFeedback] = useState("");
    const [pending, setPending] = useState(false);
    const [error, setError] = useState("");
    const submitting = useRef(false);
    const decision = approvalDecision(messages, requestId, approval.recipient);
    const canReview = !decision && sameAccount(user, approval.recipient);

    async function respond(status) {
        if (!canReview || submitting.current) return;
        submitting.current = true;
        setPending(true);
        setError("");
        const path = `workspace/${encodeURIComponent(projectId)}`;
        try {
            const latest = readDeskWorkspace(await deskRequest(path));
            if (approvalDecision(latest.messages, requestId, approval.recipient)) {
                await refresh();
                return;
            }
            await deskRequest(`${path}/actions`, { method: "POST", body: {
                action: "comment", version: latest.version,
                text: approvalMessage({ kind: "decision", requestId, status, feedback: feedback.trim() }),
            } });
            await refresh();
            setFeedback("");
        } catch (failure) {
            setError(failure.message);
        } finally {
            submitting.current = false;
            setPending(false);
        }
    }

    return <div className="desk-approval">
        <p><strong>{approvalStatus(decision?.status)}</strong> · {approval.title} · Version {approval.version}</p>
        <p>Reviewer: {approval.recipient.name || approval.recipient.email || "Project member"}</p>
        {approval.note && <MessageText text={approval.note} />}
        {approval.snapshot && <details>
            <summary>Read submitted brief</summary>
            <p>{approval.snapshot}</p>
        </details>}
        {approval.attachment && <button type="button" className="desk-profile-link" onClick={async () => {
            try {
                await downloadDeskFile(projectId, approval.attachment);
            } catch {
                setError("Could not download the submitted brief.");
            }
        }}>Download submitted brief</button>}
        {canReview && <>
            <label>Review feedback (optional)
                <textarea value={feedback} rows={2} maxLength={500} disabled={pending}
                    onChange={(event) => setFeedback(event.target.value)} data-enter-newline />
            </label>
            <div className="brief-actions">
                <button type="button" className="button button-primary" disabled={pending} onClick={() => respond("approved")}>Approve</button>
                <button type="button" className="button button-secondary" disabled={pending} onClick={() => respond("changes-requested")}>Request changes</button>
            </div>
        </>}
        {error && <p role="alert">{error}</p>}
    </div>;
}
