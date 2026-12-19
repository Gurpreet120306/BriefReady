import LoadingBook, { BookFlipIcon } from "./LoadingBook";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useOutletContext, useSearchParams } from "react-router-dom";
import { useAuth } from "./authContext";
import { availabilityFor, clientAvailability, deskRequest, listDeskProjects, presenceHeartbeat, presenceText, setTabPresence } from "./deskApi";
import { approvalStatus, readApprovalMessage } from "./deskApproval";
import DeskConversation from "./DeskConversation";
import GuestSignupPrompt from "./GuestSignupPrompt";
import DirectMessaging from "./DirectMessaging";
import DeskUnreadCount from "./DeskUnreadCount";
import { ClientIdentity, MemberAvatar, MessageTime, Status } from "./DeskPeople";
import { markDeskMessageRead, useConversationUnread } from "./deskUnread";
import ProjectPicker from "./ProjectPicker";
import SharedProject, { InvitationDetails, ProjectInvitation, SharedProgress } from "./SharedProject";
import DeliverablesChecklist from "./DeliverablesChecklist";
import useDeliverableBoard from "./useDeliverableBoard";
import { useDeskLive } from "./useDeskLive";
import { resolveProjectCode } from "./projectCode";
import { normalizedTitle } from "./boardState";
import { closePopup, dialogDismissal, showDialogFrom } from "./popupMotion";
import "./Dashboard.css";
import "./Desk.css";

const views = [
    ["developers", "Invitations", "people"],
    ["todo", "To do", "list-check"],
    ["history", "History", "clock-history"],
    ["messages", "Messages", "chat-left-text"],
    ["shared", "Shared project", "people-fill"],
];

const initialBrief = { brief: null, briefError: "" };
const invitationCode = /^([\da-f]{24})\.([\w-]{20,100})$/i;
const shortInvitationCode = /^(?:[a-z0-9]{9}|[a-z0-9]{3}(?:-[a-z0-9]{3}){2})$/i;

function Icon({ name }) {
    return <i className={`bi bi-${name}`} aria-hidden="true" />;
}

function ConversationChoice({ id, title, user, liveDesk }) {
    const other = useDeskLive(id === liveDesk.projectId ? null : id, String(user.id ?? user.email ?? ""), 12000);
    const source = id === liveDesk.projectId ? liveDesk : other;
    const unread = useConversationUnread(id, user, source.workspace?.messages);
    return <Link className="desk-conversation-choice" to={`?project=${encodeURIComponent(id)}&view=messages`}>
        <ClientIdentity workspace={source.workspace} checkedAt={source.checkedAt} />
        <small>{title || "Untitled project"}</small>
        <DeskUnreadCount {...unread} />
    </Link>;
}

export default function Desk() {
    const { user } = useAuth();
    const { lastProjectId, recentProjects, liveDesk } = useOutletContext();
    const { hash } = useLocation();
    const [params, setParams] = useSearchParams();
    const [code, setCode] = useState("");
    const [codeError, setCodeError] = useState("");
    const [projects, setProjects] = useState(null);
    const [error, setError] = useState("");
    const [joining, setJoining] = useState(false);
    const joinLock = useRef(false);
    const seenInvitations = useRef(new Map());
    const [projectListRevision, setProjectListRevision] = useState(0);

    useEffect(() => {
        const controller = new AbortController();
        async function loadProjects() {
            try {
                const records = await listDeskProjects(controller.signal);
                if (!controller.signal.aborted) setProjects(records);
            } catch {
                if (!controller.signal.aborted) setError("Could not load your project list.");
            }
        }
        loadProjects();
        return () => controller.abort();
    }, [projectListRevision]);

    const view = hash === "#desk-invite" ? "developers"
        : hash === "#desk-messages" ? "messages"
        : params.get("view") === "direct" ? "direct"
        : views.some(([id]) => id === params.get("view")) ? params.get("view") : "developers";
    const requestedProject = params.get("project");
    const directPeerId = params.get("peer");
    const inviteCode = params.get("invite");
    const projectId = requestedProject || (projects?.some(({ id }) => String(id) === lastProjectId) && lastProjectId)
        || (projects?.[0]?.id == null ? "" : String(projects[0].id));
    const project = projects?.find(({ id }) => String(id) === projectId);

    useEffect(() => {
        if (inviteCode || requestedProject || !projectId) return;
        setParams((current) => {
            const next = new URLSearchParams(current);
            next.set("project", projectId);
            return next;
        }, { replace: true });
    }, [inviteCode, requestedProject, projectId, setParams]);

    useEffect(() => {
        if (hash !== "#desk-invite" || !projectId) return;
        const messages = document.getElementById(hash.slice(1));
        messages?.scrollIntoView({ block: "nearest" });
        messages?.focus({ preventScroll: true });
    }, [hash, projectId, liveDesk.workspace?.owner]);

    function changeParam(name, value) {
        setParams((current) => {
            const next = new URLSearchParams(current);
            next.set(name, value);
            return next;
        });
    }

    async function joinProject(value) {
        if (joinLock.current) return;
        const code = value.trim();
        const match = code.match(invitationCode);
        if (!match && !shortInvitationCode.test(code)) {
            setCodeError("Enter a valid invitation code.");
            return;
        }
        joinLock.current = true;
        setJoining(true);
        setCodeError("");
        try {
            const result = await deskRequest(match ? `workspace/${match[1]}/join` : "workspace/join", {
                method: "POST", body: { code: match ? match[2] : code },
            });
            const id = match ? match[1] : result.project_id;
            setCode("");
            setError("");
            setProjectListRevision((current) => current + 1);
            setParams({ project: id, view: "shared" }, { replace: true });
        } catch (failure) {
            setCodeError(failure.message);
        } finally {
            joinLock.current = false;
            setJoining(false);
        }
    }

    const invitations = user.role === "developer" && !user.is_guest && !inviteCode && (
        <ReceivedInvitations key={user.id} accountId={user.id} seenByAccount={seenInvitations}
            onAccept={(id) => {
                setError("");
                setProjectListRevision((current) => current + 1);
                setParams({ project: id, view: "shared" }, { replace: true });
            }} />
    );

    return (
        <main className="workspace-page desk-page dashboard-page">
            <header className="workspace-page-heading desk-header">
                <div><h1>Desk</h1><p>Coordinate project work with your developers and clients.</p></div>
                <ProjectPicker key={projectId} label="Project" value={projectId}
                    options={[...(projectId && !project ? [{ slug: projectId, title: "Current project" }] : []),
                        ...(projects ?? []).map(({ id, title }) => ({ slug: String(id), title: title || "Untitled project" }))]}
                    onChange={(value) => changeParam("project", value)}
                    footer={(
                        <form className="desk-code-form" onSubmit={(event) => {
                            event.preventDefault();
                            if (invitationCode.test(code.trim())) {
                                joinProject(code);
                                return;
                            }
                            if (projects === null && !error) {
                                setCodeError("Wait for the project list to load, then try again.");
                                return;
                            }
                            const result = resolveProjectCode(code, projects ?? []);
                            if (!result.id) {
                                if (shortInvitationCode.test(code.trim())) {
                                    if (user.is_guest) setParams({ invite: code.trim() });
                                    else joinProject(code);
                                    return;
                                }
                                setCodeError(projects === null ? error : result.error);
                                return;
                            }
                            setCodeError("");
                            changeParam("project", result.id);
                            setCode("");
                        }}>
                            <label htmlFor="desk-code">Project or invitation code</label>
                            <input id="desk-code" value={code} placeholder="ah4-39i-wud"
                                autoCapitalize="none" autoComplete="off" spellCheck={false}
                                aria-invalid={codeError ? true : undefined} aria-describedby={codeError ? "desk-code-error" : undefined}
                                onChange={(event) => {
                                    setCode(event.target.value);
                                    setCodeError("");
                                }} required />
                            <button className="button button-secondary" type="submit" disabled={joining}>{joining ? "Joining…" : "Open project"}</button>
                            {codeError && <p id="desk-code-error" role="alert">{codeError}</p>}
                        </form>
                    )} />
            </header>
            {(!projectId || view === "direct") && invitations}
            {error && <p className="desk-error" role="alert">{error}</p>}
            {inviteCode ? <section className="dash-card desk-panel">
                <h2>Join the shared project</h2>
                <p>Accept this invitation to view the brief, track progress, and participate in project decisions.</p>
                {codeError && <p role="alert">{codeError}</p>}
                <div className="brief-actions">
                    {user.is_guest ? <GuestSignupPrompt title="Sign in to join a shared project"
                        autoOpen={false} triggerLabel="Accept invitation"
                        returnTo={`/dashboard/desk?invite=${encodeURIComponent(inviteCode)}`}>
                        Sign in to accept project invitations.
                    </GuestSignupPrompt> : <button className="button button-primary" type="button" disabled={joining}
                        onClick={() => joinProject(inviteCode)}>{joining ? "Joining…" : "Accept invitation"}</button>}
                    <button className="button button-secondary" type="button" disabled={joining}
                        onClick={() => { setCodeError(""); setParams({}, { replace: true }); }}>Cancel</button>
                </div>
            </section> : view === "direct" ? (
                <section className="dash-card desk-panel desk-messages" aria-label="Direct messages">
                    <header>
                        <h2>Messages</h2>
                        <Link className="button button-secondary" to={projectId ? `?project=${encodeURIComponent(projectId)}&view=messages` : "?view=messages"}>Project messages</Link>
                    </header>
                    <DirectMessaging key={user.id} user={user} peerId={directPeerId} onBack={() => {
                        setParams((current) => {
                            const next = new URLSearchParams(current);
                            next.delete("peer");
                            return next;
                        }, { replace: true });
                    }} />
                </section>
            ) : projectId ? (
                <DeskProject key={projectId} projectId={projectId} projectTitle={project?.title} user={user}
                    view={view} reviewId={params.get("review")} deliverableId={params.get("deliverable")} messageId={params.get("message")}
                    recentProjects={recentProjects} liveDesk={liveDesk} projects={projects ?? []} invitations={invitations} />
            ) : (
                <section className="dash-card desk-panel">
                    {projects === null && !error ? <LoadingBook>Loading projects…</LoadingBook> : <>
                        <h2>Open a project to use Desk</h2>
                        <p>Desk keeps developers, deliverables, and messages together for each project.</p>
                        <Link className="button button-secondary" to="?view=direct">Direct messages</Link>
                        <Link className="button button-primary" to="/dashboard?new=brief">Generate a brief</Link>
                    </>}
                </section>
            )}
        </main>
    );
}

function ReceivedInvitations({ accountId, seenByAccount, onAccept }) {
    const [invitations, setInvitations] = useState([]);
    const [acceptError, setAcceptError] = useState("");
    const [pending, setPending] = useState("");
    const [revision, setRevision] = useState(0);
    const accepting = useRef(false);
    const dialog = useRef(null);
    const trigger = useRef(null);
    useEffect(() => {
        if (!invitations.length) return;
        const seen = seenByAccount.current.get(accountId) ?? new Set();
        const hasNewInvitation = invitations.some(({ id }) => !seen.has(id));
        invitations.forEach(({ id }) => seen.add(id));
        seenByAccount.current.set(accountId, seen);
        if (hasNewInvitation) showDialogFrom(dialog.current, trigger.current);
    }, [accountId, invitations, seenByAccount]);

    useEffect(() => {
        const controller = new AbortController();
        const { signal } = controller;
        let timer;

        async function load() {
            try {
                const result = await deskRequest("workspace/invitations/received", { signal });
                if (!signal.aborted && !accepting.current && Array.isArray(result.items)) {
                    setInvitations(result.items);
                }
            } catch {
                // Keep the last confirmed invitations visible while polling retries.
            } finally {
                if (!signal.aborted) timer = window.setTimeout(load, 20000);
            }
        }

        void load();
        return () => {
            controller.abort();
            window.clearTimeout(timer);
        };
    }, [revision]);

    async function accept(invitation) {
        if (accepting.current) return;
        accepting.current = true;
        setPending(invitation.id);
        setAcceptError("");
        try {
            await deskRequest(`workspace/${encodeURIComponent(invitation.project_id)}/invitations/accept`, {
                method: "POST", body: { invitation_id: invitation.id },
            });
            setInvitations((current) => current.filter(({ project_id }) => project_id !== invitation.project_id));
            onAccept(invitation.project_id);
        } catch (error) {
            setAcceptError(error.message);
        } finally {
            setRevision((current) => current + 1);
            setPending("");
            accepting.current = false;
        }
    }

    if (!invitations.length) return null;

    return <div className="desk-invitations">
        <button ref={trigger} type="button" className="button button-secondary" aria-haspopup="dialog"
            onClick={() => showDialogFrom(dialog.current, trigger.current)}>
            <Icon name="envelope" />
            Pending invitations <span className="desk-count">{invitations.length}</span>
        </button>
        <dialog ref={dialog} className="brief-share-dialog desk-invitation-dialog"
            aria-labelledby="desk-invitations-received" {...dialogDismissal(Boolean(pending))}>
            <h2 id="desk-invitations-received">Invitations received</h2>
            {acceptError && <p className="desk-error" role="alert">{acceptError}</p>}
            <ul className="desk-rows">
                {invitations.map((invitation) => <li key={invitation.id}>
                    <div>
                        <strong>{invitation.title}</strong>
                        <small>From {invitation.client_name}</small>
                    </div>
                    <button type="button" className="button button-primary" disabled={Boolean(pending)}
                        aria-label={pending === invitation.id ? "Accepting invitation…" : `Accept invitation to ${invitation.title}`}
                        onClick={() => accept(invitation)}>
                        {pending === invitation.id ? "Accepting…" : "Accept"}
                    </button>
                </li>)}
            </ul>
            <div className="brief-actions">
                <button type="button" className="button button-secondary" disabled={Boolean(pending)}
                    onClick={() => closePopup(dialog.current)}>Close</button>
            </div>
        </dialog>
    </div>;
}

function DeskAttention({ projectId, workspace, unread, canReview, canWork }) {
    const [expandedUpdates, setExpandedUpdates] = useState(null);
    function collapseOnOpen(event) {
        if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) setExpandedUpdates(null);
    }
    const base = `?project=${encodeURIComponent(projectId)}`;
    const reviews = canReview ? workspace.items.filter(({ delivery }) => delivery === "review") : [];
    const tasks = canWork ? workspace.items.filter(({ delivery, review_feedback: feedback }) =>
        delivery === "progress" && feedback) : [];
    // Review requests and requested changes are represented by the current deliverable state.
    // Their older chat notifications must not reappear when the deliverable leaves that stage.
    const messages = unread.filter(({ deliverableReviewId, deliverableDecisionId, text }) =>
        !(canReview && deliverableReviewId)
        && !(canWork && deliverableDecisionId && text.startsWith("Changes requested for "))).toReversed();
    const updates = [
                ...reviews.map(({ id, title }) => <li key={`review-${id}-${workspace.messages.findLast(
                    ({ deliverableReviewId }) => deliverableReviewId === id)?.id ?? ""}`}>
                    <Link to={`${base}&view=todo&review=${encodeURIComponent(id)}`} onClick={collapseOnOpen}>
                        <Icon name="clipboard-check" /> <span><strong>{title}</strong><small>Ready for your review</small></span>
                    </Link>
                </li>),
                ...tasks.map(({ id, title }) => <li key={`task-${id}-${workspace.messages.findLast(
                    ({ deliverableDecisionId }) => deliverableDecisionId === id)?.id ?? ""}`}>
                    <Link to={`${base}&view=todo&deliverable=${encodeURIComponent(id)}`} onClick={collapseOnOpen}>
                        <Icon name="list-task" /> <span><strong>{title}</strong>
                            <small>Changes requested</small></span>
                    </Link>
                </li>),
                ...messages.map(({ id, text, author, deliverableDecisionId, time }) => <li key={`message-${id}`}>
                    <Link to={`${base}&view=messages&message=${encodeURIComponent(id)}`} onClick={collapseOnOpen}>
                        <Icon name="chat-left-text" /> <span>
                            <strong>{deliverableDecisionId ? text.split("\n", 1)[0] : `Message from ${author.name || author.username || "a project member"}`}</strong>
                            {time && <MessageTime value={time} />}
                        </span>
                    </Link>
                </li>),
    ];
    const updateKeys = JSON.stringify(updates.map(({ key }) => key));
    if (expandedUpdates !== null && expandedUpdates !== updateKeys) setExpandedUpdates(null);
    const expanded = expandedUpdates === updateKeys;
    if (!updates.length) return null;
    return <section className="dash-card desk-panel desk-attention" aria-labelledby="desk-attention-title">
        <h2 id="desk-attention-title">
            <button className="desk-attention-toggle" type="button" aria-expanded={expanded}
                aria-controls="desk-attention-updates" onClick={() => setExpandedUpdates(expanded ? null : updateKeys)}>
                Needs your attention <span className="desk-count" aria-live="polite" aria-atomic="true">
                    {updates.length}<span className="visually-hidden"> pending updates</span>
                </span>
                <Icon name={expanded ? "chevron-up" : "chevron-down"} />
            </button>
        </h2>
        <ul id="desk-attention-updates" className="desk-attention-list" hidden={!expanded}>{updates}</ul>
    </section>;
}

function ScopeDeliverableSuggestions({ brief, pending, onAdd }) {
    const current = new Set(brief.deliverables.map(({ title }) => normalizedTitle(title)));
    const suggestions = [...new Map(brief.confirmed_requirements
        .filter(({ requirement }) => !current.has(normalizedTitle(requirement)))
        .map((row) => [normalizedTitle(row.requirement), row])).values()];
    if (!suggestions.length) return null;
    return <details className="dash-card desk-panel desk-scope-suggestions">
        <summary>Review deliverable suggestions ({suggestions.length})</summary>
        <form onSubmit={(event) => {
            event.preventDefault();
            const selected = new Set(new FormData(event.currentTarget).getAll("suggestion"));
            const additions = suggestions.filter(({ requirement }) => selected.has(requirement));
            if (additions.length) onAdd([...brief.deliverables, ...additions.map(({ requirement, source_quote }) => ({
                title: requirement, source_quote, status: "confirmed", completed: false,
            }))]);
        }}>
            <fieldset disabled={pending}>
                <legend>Choose items from confirmed scope</legend>
                {suggestions.map(({ requirement }) => <label key={requirement}>
                    <input type="checkbox" name="suggestion" value={requirement} /> {requirement}
                </label>)}
            </fieldset>
            <button className="button button-secondary" type="submit" disabled={pending}>Add selected deliverables</button>
        </form>
    </details>;
}

function DeskProject({ projectId, projectTitle, user, view, reviewId, deliverableId, messageId, recentProjects, liveDesk, projects, invitations }) {
    const [{ brief, briefError }, setData] = useState(initialBrief);
    const [reloadBrief, setReloadBrief] = useState(0);
    const [pending, setPending] = useState("");
    const [notice, setNotice] = useState("");
    const [error, setError] = useState("");
    const viewStart = useRef(null);
    const messagesView = view === "messages";

    function returnToViews() {
        if (!window.matchMedia("(max-width: 700px)").matches) return;
        const marker = viewStart.current;
        if (marker?.getBoundingClientRect().top < 0) {
            requestAnimationFrame(() => marker.scrollIntoView({ block: "start" }));
        }
    }
    const [invite, setInvite] = useState("");
    const [inviteError, setInviteError] = useState("");
    const [developerInviteCode, setDeveloperInviteCode] = useState("");
    const busy = useRef(false);
    const mounted = useRef(false);
    const projectPath = `workspace/${encodeURIComponent(projectId)}`;
    const briefPath = `briefs/${encodeURIComponent(projectId)}`;
    const sameProject = liveDesk.projectId === projectId;
    const workspace = sameProject ? liveDesk.workspace : null;
    const actor = String(user.id);
    const canReview = user.role === "client" && workspace?.owner === actor;
    const selectedReview = canReview && workspace.items.some(({ id, delivery }) => id === reviewId && delivery === "review");

    useEffect(() => {
        if (view !== "todo" || !selectedReview) return;
        const form = document.getElementById(`deliverable-review-${reviewId}`);
        form?.focus({ preventScroll: true });
        form?.scrollIntoView({ block: "center" });
    }, [view, reviewId, selectedReview]);
    const isCollaborator = Boolean(workspace?.owner && workspace.owner !== actor);

    useEffect(() => {
        mounted.current = true;
        return () => { mounted.current = false; };
    }, []);

    useEffect(() => {
        if (isCollaborator) return;
        const controller = new AbortController();
        let timer;
        async function loadBrief() {
            try {
                const result = await deskRequest(briefPath, { signal: controller.signal });
                if (!controller.signal.aborted) setData((current) => ({
                    brief: current.brief?.version > result.version ? current.brief : result,
                    briefError: "",
                }));
            } catch (error) {
                if (!controller.signal.aborted) setData((current) => ({ ...current, briefError: error.message }));
            } finally {
                if (!controller.signal.aborted) timer = window.setTimeout(loadBrief, 8000);
            }
        }
        loadBrief();
        return () => {
            controller.abort();
            window.clearTimeout(timer);
        };
    }, [briefPath, reloadBrief, isCollaborator]);

    const sharedError = sameProject ? liveDesk.error : "";
    const now = liveDesk.checkedAt;
    const messages = workspace?.messages ?? [];
    const unread = useConversationUnread(projectId, user, messages);
    const ownPresence = availabilityFor(messages, user, now);
    const isOnline = ownPresence === "online";
    const presencePending = pending === "presence";
    const presenceAction = isOnline ? "Go offline" : user.role === "client" ? "Go online & notify" : "Go online";
    const clientPresence = user.role === "developer" ? clientAvailability(messages, now) : null;
    const version = Number(workspace?.version ?? brief?.version);
    const canPost = Boolean(workspace && !sharedError && Number.isInteger(version) && version >= 1);
    const deliverables = brief?.deliverables ?? [];
    const todoCount = isCollaborator ? workspace.items.filter(({ delivery }) => delivery !== "done").length
        : brief ? deliverables.filter(({ completed }) => !completed).length : null;
    const title = brief?.title || workspace?.brief?.title || projectTitle;
    const boardState = useDeliverableBoard(projectId, brief);

    async function run(kind, operation, onSuccess, message) {
        if (busy.current) return;
        busy.current = true;
        setPending(kind);
        setError("");
        setNotice("");
        try {
            const result = await operation();
            if (!mounted.current) return;
            onSuccess?.(result);
            setNotice(message);
            await liveDesk.refresh();
        } catch (failure) {
            if (mounted.current) {
                setError(failure.message);
                if (kind === "todo") setReloadBrief((current) => current + 1);
                else await liveDesk.refresh();
            }
        } finally {
            busy.current = false;
            if (mounted.current) setPending("");
        }
    }

    function post(kind, body, onSuccess, message) {
        if (!canPost) return;
        const item = workspace.items.find(({ id }) => id === body.target);
        const update = body.action === "deliverable_review"
            ? unread.messages.findLast(({ deliverableReviewId }) => deliverableReviewId === body.target)
            : body.action === "progress" && item?.delivery !== body.stage
                ? unread.messages.findLast(({ deliverableDecisionId }) => deliverableDecisionId === body.target)
                : undefined;
        return run(kind, () => deskRequest(`${projectPath}/actions`, {
            method: "POST", body: { ...body, version },
        }), (result) => {
            if (update) markDeskMessageRead(projectId, user, update.id);
            onSuccess?.(result);
        }, message);
    }

    function changePresence() {
        const next = isOnline ? "offline" : "online";
        if (next === "offline") setTabPresence(user, projectId, false);
        post("presence", { action: "comment", text: presenceText[next] }, () => setTabPresence(user, projectId, next === "online"),
            next === "online" ? "Live notice posted to project messages." : "Offline notice posted to project messages.");
    }

    function inviteDeveloper(event) {
        event.preventDefault();
        const target = invite.trim().replace(/^@/, "");
        const valid = target.includes("@") ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(target)
            : /^[a-z0-9_]{3,40}$/i.test(target);
        if (!valid) {
            setInviteError("Enter a valid email address or a username with 3 to 40 letters, numbers, or underscores.");
            return;
        }
        setInviteError("");
        post("invite", { action: "invite", target, text: target }, ({ code: token }) => {
            setInvite("");
            setDeveloperInviteCode(token || "");
        }, "Invitation requested.");
    }

    function persistDeliverables(nextItems, nextRequirements = brief?.confirmed_requirements ?? [], applyBoardChange, removedId) {
        if (!brief?.version || briefError) return;
        run("todo", () => deskRequest(briefPath, {
            method: "PATCH",
            body: { version: brief.version, deliverables: nextItems, confirmed_requirements: nextRequirements, removed_deliverable_id: removedId },
        }), (updated) => {
            setData((current) => current.brief?.version > updated.version ? current : { brief: updated, briefError: "" });
            applyBoardChange?.();
        }, "Checklist changes saved.");
    }

    function persistBoardStage(index, stage) {
        const target = brief?.delivery_ids?.[index];
        if (user.role !== "developer" || !target || !canPost) return;
        post("todo", { action: "progress", target, stage }, ({ brief: updated }) => {
            setData((current) => current.brief?.version > updated.version ? current : { brief: updated, briefError: "" });
        }, "Progress updated.");
    }

    const canInviteClient = view === "developers" && user.role === "developer" && workspace?.owner === actor;
    const waitingForInviteLayout = view === "developers" && user.role === "developer" && !workspace && !sharedError;

    function showChecklistNotice(message, kind) {
        setError(kind === "error" ? message : "");
        setNotice(kind === "error" ? "" : message);
    }

    return (
        <>
            {workspace && !user.is_guest && <DeskAttention projectId={projectId} workspace={workspace}
                unread={unread.messages} canReview={canReview} canWork={isCollaborator && user.role === "developer"} />}
            <div ref={viewStart} className="desk-view-start" />
            <div className="workspace-toolbar desk-view-toolbar">
                <nav className="workspace-index" aria-label="Desk views">
                    {views.map(([id, label]) => (
                        <Link key={id} to={`?project=${encodeURIComponent(projectId)}&view=${id}`}
                            aria-current={view === id ? "page" : undefined}>
                            {id === "developers" && user.role === "client" ? "Developers" : label}{id === "todo" && todoCount !== null && <span className="desk-count">{todoCount}</span>}{id === "messages" && <DeskUnreadCount {...unread} />}
                        </Link>
                    ))}
                </nav>
                <nav className="workspace-index desk-mobile-views" aria-label="Mobile Desk views">
                    {views.map(([id, label, icon]) => (
                        <Link key={id} to={`?project=${encodeURIComponent(projectId)}&view=${id}`}
                            aria-current={view === id ? "page" : undefined} onClick={returnToViews}>
                            <Icon name={icon} />
                            <span>{id === "shared" ? "Shared" : id === "developers" && user.role === "client" ? "Developers" : label}{id === "todo" && todoCount !== null && <span className="desk-count">{todoCount}</span>}{id === "messages" && <DeskUnreadCount {...unread} />}</span>
                        </Link>
                    ))}
                </nav>
            </div>
            {!canInviteClient && !waitingForInviteLayout && invitations}
            {error && <p className="desk-error" role="alert">{error}</p>}
            {notice && <p className="desk-notice" role="status">{notice}</p>}
            {sharedError && <p className="desk-error" role="alert">{sharedError} <button type="button" onClick={liveDesk.refresh}>Retry</button></p>}
            {view === "developers" && user.role === "client" && <div className="desk-layout">
                <section className="dash-card desk-panel" aria-labelledby="desk-connected-developers">
                    <div className="desk-panel-body">
                        <h2 id="desk-connected-developers">Connected developers</h2>
                        {!workspace && !sharedError && <LoadingBook>Loading developers…</LoadingBook>}
                        {workspace && (workspace.developers.length ? (
                            <ul className="desk-rows">
                                {workspace.developers.map((developer) => (
                                    <li key={developer.id || developer.username || developer.name}>
                                        <MemberAvatar member={developer} />
                                        <div>
                                            <strong>{developer.name || developer.username || "Developer"}</strong>
                                            {developer.username && <small>@{developer.username}</small>}
                                            {developer.id && (user.is_guest ? <GuestSignupPrompt
                                                title="Sign in to message developers" autoOpen={false}
                                                triggerLabel={`Message ${developer.name || developer.username || "developer"}`}
                                                triggerContent="Message" triggerClassName="button button-secondary">
                                                Sign in to message this developer.
                                            </GuestSignupPrompt> :
                                                <Link className="button button-secondary"
                                                    aria-label={`Message ${developer.name || developer.username || "developer"}`}
                                                    to={`?project=${encodeURIComponent(projectId)}&view=direct&peer=${encodeURIComponent(developer.id)}`}>
                                                    Message
                                                </Link>
                                            )}
                                        </div>
                                        <Status status={availabilityFor(messages, developer, now)} />
                                    </li>
                                ))}
                            </ul>
                        ) : <p className="desk-empty">No developers have joined this project yet.</p>)}
                    </div>
                </section>
            </div>}
            {canInviteClient && <ProjectInvitation
                role={user.role} actions={invitations} disabled={!canPost || Boolean(pending)}
                invite={(email, onSuccess) => post("invite", { action: "invite", invite_email: email || null }, onSuccess, "Invitation ready to share.")} />}
            {view === "developers" && !isCollaborator && (user.role === "client" || user.is_guest) && <div className="desk-layout">
                <section className="desk-panel-body" aria-label="Project invitations">
                    {user.is_guest && <GuestSignupPrompt title="Sign in to invite developers"
                        autoOpen={false} triggerLabel="Invite a developer">
                        Sign in to invite developers to this project.
                    </GuestSignupPrompt>}
                    {user.role === "client" && !user.is_guest && <form className="desk-invite" onSubmit={inviteDeveloper}>
                        <label htmlFor="desk-invite">Invite a developer by email or username</label>
                        <div>
                            <input id="desk-invite" type="text" value={invite}
                                autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={254}
                                placeholder="Email address or username" required disabled={!canPost || pending === "invite"}
                                aria-invalid={inviteError ? true : undefined}
                                aria-describedby={inviteError ? "desk-invite-error" : undefined}
                                onChange={(event) => {
                                    setInvite(event.target.value);
                                    setInviteError("");
                                }} />
                            <button className="button button-secondary" disabled={!canPost || Boolean(pending)} type="submit">Invite</button>
                        </div>
                        {inviteError && <p id="desk-invite-error" className="desk-invite-error" role="alert">{inviteError}</p>}
                    </form>}
                    {developerInviteCode && <InvitationDetails key={developerInviteCode} code={developerInviteCode} />}

                </section>
            </div>}
            {view === "history" && <div className="desk-layout">
                <section className="dash-card desk-panel">
                    <div className="desk-panel-body">
                        <h2>History</h2>
                        <p>Review activity and revisit recently opened briefs.</p>
                        <DeskHistory events={workspace?.events ?? []} recentProjects={recentProjects} loaded={Boolean(workspace)} />
                    </div>
                </section>
            </div>}
            {view === "shared" && <div className="desk-layout">
                <SharedProject projectId={projectId} workspace={workspace} user={user} pending={Boolean(pending)} canPost={canPost} post={post} />
            </div>}
            <div className={view === "todo" ? "desk-layout" : undefined} hidden={view !== "todo"}>
                {view === "todo" && canReview && reviewId && !selectedReview && (
                    <p role="status">This deliverable is no longer awaiting review.</p>
                )}
                {view === "todo" && canReview &&
                    workspace.items.some(({ delivery }) => delivery === "review") && (
                        <section className="dash-card desk-panel">
                            <h2>Ready for review</h2>
                            {workspace.items.filter(({ delivery }) => delivery === "review").map((item) => (
                                <DeliverableReview key={item.id} item={item} disabled={!canPost || Boolean(pending)}
                                    onReview={(verdict, text) => post("todo", {
                                        action: "deliverable_review", target: item.id, verdict, text,
                                    }, ({ brief: updated }) => {
                                        setData((current) => current.brief?.version > updated.version
                                            ? current : { brief: updated, briefError: "" });
                                    }, verdict === "approved" ? "Deliverable approved." : "Feedback sent to the project.")} />
                            ))}
                        </section>
                    )}
                {!isCollaborator && briefError && <p className="desk-error" role="alert">{briefError}</p>}
                {!isCollaborator && !brief && !briefError && <LoadingBook>Loading deliverables…</LoadingBook>}
                {view === "todo" && !isCollaborator && brief && user.role === "client" && !user.is_guest &&
                    <ScopeDeliverableSuggestions brief={brief} pending={Boolean(pending || briefError)} onAdd={persistDeliverables} />}
                {!isCollaborator && brief && <DeliverablesChecklist data={brief} briefId={projectId} boardState={boardState} workflow
                    saving={pending === "todo"} readOnly={!brief.version || Boolean(briefError || (pending && pending !== "todo"))}
                    canChangeProgress={user.role === "developer"}
                    canManageItems={user.role === "client" && !user.is_guest} guest={user.is_guest}
                    waitsForClientReview focusedItemId={view === "todo" && user.role === "developer" ? deliverableId : null}
                    onStageChange={canPost && brief.delivery_ids?.length === deliverables.length ? persistBoardStage : undefined}
                    saveInFlight={busy} persistDeliverables={persistDeliverables} showNotice={showChecklistNotice} />}
                {isCollaborator && <div className="dash-card desk-panel">
                    <SharedProgress key={deliverableId ?? "progress"} items={workspace.items}
                        focusedItemId={view === "todo" && user.role === "developer" ? deliverableId : null}
                        showBoard workflow waitsForClientReview
                        canUpdate={canPost && user.role === "developer"} pending={Boolean(pending)}
                        onProgress={(target, stage) => post("progress", { action: "progress", target, stage }, undefined, "Progress updated.")} />
                </div>}
            </div>
            {messagesView && <div className="desk-layout desk-messages-view">
                <section className="dash-card desk-messages" id="desk-messages" aria-labelledby="desk-messages-title">
                    <header><span className="desk-avatar"><Icon name="chat-left-text" /></span>
                        <div><h2 id="desk-messages-title">Messages</h2><p>Switch between project conversations.</p></div>
                        <Link className="button button-secondary" to={`?project=${encodeURIComponent(projectId)}&view=direct`}>Direct messages</Link>
                        <a className="desk-mobile-conversation-link" href="#desk-conversation-list"
                            onClick={(event) => {
                                event.preventDefault();
                                const list = document.getElementById("desk-conversation-list");
                                list?.focus({ preventScroll: true });
                                list?.scrollIntoView({ block: "start" });
                            }}>Conversations</a>
                    </header>
                    {user.is_guest ? <GuestSignupPrompt title="Sign in to update availability" autoOpen={false}
                        triggerLabel="Update availability" triggerClassName="button button-secondary">
                        Sign in to update your availability and notify project members.
                    </GuestSignupPrompt> : <div className="desk-presence" role="group" aria-label="Project availability">
                        {clientPresence && <div><span className="field-label">Client availability</span><Status status={clientPresence} /></div>}
                        <div><span className="field-label">Your availability</span>
                            <Status status={workspace && ownPresence === "unknown" ? "offline" : ownPresence} /></div>
                        <button type="button" className="button button-secondary desk-presence-action"
                            aria-busy={presencePending} onClick={changePresence} disabled={!canPost || Boolean(pending)}>
                            {presencePending ? <BookFlipIcon /> : <Icon name={isOnline ? "bell-slash" : "bell"} />}
                            {presencePending ? "Updating availability…" : presenceAction}
                        </button>
                        <span className="visually-hidden" role="status">{presencePending ? "Updating availability…" : ""}</span>
                    </div>}
                    {user.is_guest ? <GuestSignupPrompt title="Sign in to use project messages">
                        Sign in to message developers about this project.
                    </GuestSignupPrompt> : <DeskConversation projectId={projectId} user={user} liveDesk={liveDesk} title={title}
                        targetMessageId={messageId} readOnlyTarget={Boolean(messageId)} jumpToTarget={Boolean(messageId)} />}
                    <section id="desk-conversation-list" tabIndex={-1} className="desk-conversations" aria-label="Project conversations">
                        <span className="field-label">Active conversation</span>
                        <strong>{title || "Current project"}</strong>
                        <span className="field-label">Other conversations</span>
                        {projects.filter(({ id }) => String(id) !== projectId).map(({ id, title }) => (
                            <ConversationChoice key={id} id={String(id)} title={title} user={user} liveDesk={liveDesk} />
                        ))}
                    </section>
                </section>
            </div>}
        </>
    );
}

function DeliverableReview({ item, disabled, onReview }) {
    const [feedback, setFeedback] = useState("");
    return <form id={`deliverable-review-${item.id}`} tabIndex={-1}
        className="desk-collaboration-section desk-proposal-form" onSubmit={(event) => {
        event.preventDefault();
        if (!disabled && feedback.trim()) onReview("rejected", feedback.trim());
    }}>
        <h3>{item.title}</h3>
        <label>Feedback for the developer
            <textarea rows={2} required maxLength={10000} value={feedback} disabled={disabled}
                onChange={(event) => setFeedback(event.target.value)} />
        </label>
        <div className="brief-actions">
            <button type="button" className="button button-primary" disabled={disabled} onClick={() => onReview("approved", "")}>
                Approve
            </button>
            <button type="submit" className="button button-secondary" disabled={disabled || !feedback.trim()}>
                Request changes
            </button>
        </div>
    </form>;
}

function historyMessage(text) {
    const approval = readApprovalMessage(text);
    if (approval?.kind === "request") return `Approval requested · ${approval.title} · Version ${approval.version}`;
    if (approval?.kind === "decision") return approvalStatus(approval.status);
    return text.replace(/^\[Desk availability\] /, "");
}

function DeskHistory({ events, recentProjects, loaded }) {
    const latest = events.filter(({ text }) => text !== presenceHeartbeat).reverse().slice(0, 30);
    return (
        <>
            <h3>Project activity</h3>
            {latest.length ? <ul className="desk-rows">{latest.map(({ id, author, text, type, time }) => (
                <li key={id}><span className="desk-avatar"><Icon name="clock-history" /></span>
                    <div><strong>{author.name || author.email || "Project activity"}</strong><small>{historyMessage(text) || type || "Workspace updated"}</small></div>
                    <MessageTime value={time} /></li>
            ))}</ul> : <p className="desk-empty">{loaded ? "No project activity yet." : "Project activity is unavailable."}</p>}
            <h3>Recent projects</h3>
            {recentProjects?.length ? <ul className="desk-rows">
                {recentProjects.map(({ id, title }) => <li key={id}>
                    <Link to={`/dashboard/${encodeURIComponent(id)}`}><Icon name="file-earmark-text" /> {title}</Link>
                </li>)}
            </ul> : <p className="desk-empty">No recently opened projects.</p>}
        </>
    );
}
