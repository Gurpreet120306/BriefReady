import { closePopup, dialogDismissal, showDialogFrom } from "./popupMotion";
import { uploadDeskFile, readDeskAttachment, downloadDeskFile, MAX_DESK_FILE } from "./deskAttachments";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useOutletContext, useSearchParams } from "react-router-dom";
import { useAuth } from "./authContext";
import { availabilityFor, clientAvailability, deskRequest, presenceHeartbeat, presenceText, setTabPresence, sameAccount } from "./deskApi";
import ProjectPicker from "./ProjectPicker";
import SharedProject, { ProjectInvitation, SharedProgress } from "./SharedProject";
import DeliverablesChecklist from "./DeliverablesChecklist";
import useDeliverableBoard from "./useDeliverableBoard";
import { useDeskLive } from "./useDeskLive";
import { projectFromCode } from "./projectCode";
import "./Dashboard.css";
import "./Desk.css";

const views = [
    ["developers", "Active developers", "people"],
    ["todo", "To do", "list-check"],
    ["history", "History", "clock-history"],
    ["messages", "Messages", "chat-left-text"],
    ["shared", "Shared project", "people-fill"],
];

const dateLabel = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const initialBrief = { brief: null, briefError: "" };
const invitationCode = /^([\da-f]{24})\.([\w-]{20,100})$/i;

function Icon({ name }) {
    return <i className={`bi bi-${name}`} aria-hidden="true" />;
}

function Status({ status }) {
    const label = { online: "Online", offline: "Offline", unknown: "Status unknown" }[status];
    return <span className={`desk-status desk-status-${status}`}><span aria-hidden="true" />{label}</span>;
}

function MemberAvatar({ member }) {
    const name = member?.name || member?.email || "";
    const [failedPhoto, setFailedPhoto] = useState("");
    const photo = typeof member?.photo === "string" && /^(https?:\/\/|data:image\/(png|jpeg|webp);base64,)/i.test(member.photo) ? member.photo : "";
    return <span className="desk-avatar desk-member-avatar" aria-hidden="true">
        {photo && photo !== failedPhoto ? <img src={photo} alt="" referrerPolicy="no-referrer"
            onError={() => setFailedPhoto(photo)} /> : name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || <Icon name="person" />}
    </span>;
}

function ClientIdentity({ workspace, checkedAt }) {
    const messages = workspace?.messages ?? [];
    const client = workspace?.clients.find((member) => availabilityFor(messages, member, checkedAt) === "online") ?? workspace?.clients[0];
    return <span className="desk-client-identity">
        <MemberAvatar member={client} />
        <span><strong>{client?.name || client?.email || "Project client"}</strong>
            <Status status={client ? availabilityFor(messages, client, checkedAt) : "unknown"} />
        </span>
    </span>;
}

function ConversationChoice({ id, title, user, liveDesk, onClick }) {
    const other = useDeskLive(id === liveDesk.projectId ? null : id, String(user.id ?? user.email ?? ""), 12000);
    const source = id === liveDesk.projectId ? liveDesk : other;
    return <button type="button" onClick={onClick}>
        <ClientIdentity workspace={source.workspace} checkedAt={source.checkedAt} />
        <small>{title || "Untitled project"}</small>
    </button>;
}

function MessageTime({ value }) {
    if (!value || !Number.isFinite(Date.parse(value))) return null;
    return <time dateTime={value}>{dateLabel.format(new Date(value))}</time>;
}

export default function Desk() {
    const { user } = useAuth();
    const { lastProjectId, recentProjects, liveDesk } = useOutletContext();
    const { hash, key: locationKey } = useLocation();
    const [params, setParams] = useSearchParams();
    const [code, setCode] = useState("");
    const [codeError, setCodeError] = useState("");
    const [projects, setProjects] = useState(null);
    const [error, setError] = useState("");
    const [joining, setJoining] = useState(false);
    const joinLock = useRef(false);
    const [projectListRevision, setProjectListRevision] = useState(0);

    useEffect(() => {
        const controller = new AbortController();
        async function loadProjects() {
            try {
                const records = new Map();
                let endpoint = "workspace";
                for (let page = 1; ; page++) {
                    let result;
                    try {
                        result = await deskRequest(`${endpoint}?page=${page}`, { signal: controller.signal });
                    } catch (failure) {
                        if (page !== 1 || failure.status !== 404) throw failure;
                        endpoint = "briefs";
                        result = await deskRequest(`${endpoint}?page=${page}`, { signal: controller.signal });
                    }
                    const previousSize = records.size;
                    for (const project of result.items ?? []) records.set(String(project.id), project);
                    if (!result.has_more || records.size === previousSize) break;
                }
                if (!controller.signal.aborted) setProjects([...records.values()]);
            } catch {
                if (!controller.signal.aborted) setError("Could not load your project list.");
            }
        }
        loadProjects();
        return () => controller.abort();
    }, [projectListRevision]);

    const view = hash === "#desk-invite" ? "developers"
        : views.some(([id]) => id === params.get("view")) ? params.get("view") : "developers";
    const openMessages = hash === "#desk-messages";
    const requestedProject = params.get("project");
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
        const match = value.trim().match(invitationCode);
        if (!match) {
            setCodeError("Enter a valid invitation code.");
            return;
        }
        joinLock.current = true;
        setJoining(true);
        setCodeError("");
        try {
            const [, id, token] = match;
            await deskRequest(`workspace/${id}/join`, { method: "POST", body: { code: token } });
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
                            const id = projectFromCode(code);
                            setCodeError(id ? "" : "Enter a valid project code.");
                            if (!id) return;
                            changeParam("project", id);
                            setCode("");
                        }}>
                            <label htmlFor="desk-code">Project code or invitation code</label>
                            <input id="desk-code" value={code} onChange={(event) => {
                                setCode(event.target.value);
                                setCodeError("");
                            }} required />
                            <button className="button button-secondary" type="submit" disabled={joining}>{joining ? "Joining…" : "Open project"}</button>
                            {codeError && <p role="alert">{codeError}</p>}
                        </form>
                    )} />
            </header>
            {error && <p className="desk-error" role="alert">{error}</p>}
            {inviteCode ? <section className="dash-card desk-panel">
                <h2>Join the shared project</h2>
                <p>Accept this invitation to view the brief, track progress, and participate in project decisions.</p>
                {codeError && <p role="alert">{codeError}</p>}
                <div className="brief-actions">
                    <button className="button button-primary" type="button" disabled={joining}
                        onClick={() => joinProject(inviteCode)}>{joining ? "Joining…" : "Accept invitation"}</button>
                    <button className="button button-secondary" type="button" disabled={joining}
                        onClick={() => { setCodeError(""); setParams({}, { replace: true }); }}>Cancel</button>
                </div>
            </section> : projectId ? (
                <DeskProject key={projectId} projectId={projectId} projectTitle={project?.title} user={user}
                    view={view} openMessages={openMessages} locationKey={locationKey} recentProjects={recentProjects} liveDesk={liveDesk} projects={projects ?? []} />
            ) : (
                <section className="dash-card desk-panel">
                    {projects === null && !error ? <p role="status">Loading projects…</p> : <>
                        <h2>Open a project to use Desk</h2>
                        <p>Desk keeps developers, deliverables, and messages together for each project.</p>
                        <Link className="button button-primary" to="/dashboard?new=brief">Generate a brief</Link>
                    </>}
                </section>
            )}
        </main>
    );
}

function DeskProject({ projectId, projectTitle, user, view, openMessages, locationKey, recentProjects, liveDesk, projects }) {
    const [{ brief, briefError }, setData] = useState(initialBrief);
    const [reloadBrief, setReloadBrief] = useState(0);
    const [pending, setPending] = useState("");
    const [notice, setNotice] = useState("");
    const [error, setError] = useState("");
    const developerDialog = useRef(null);
    const viewStart = useRef(null);
    const messagesTrigger = useRef(null);
    const messagesPanel = useRef(null);
    const [messagesOverride, setMessagesOverride] = useState(null);
    const messagesView = view === "messages";
    const messagesOpen = !messagesView && (messagesOverride?.locationKey === locationKey ? messagesOverride.open : openMessages);
    const showConversation = messagesView || messagesOpen;

    function toggleMessages() {
        if (messagesOpen) messagesTrigger.current?.focus();
        setMessagesOverride({ locationKey, open: !messagesOpen });
    }

    useEffect(() => {
        if (messagesOpen) messagesPanel.current?.focus({ preventScroll: true });
    }, [messagesOpen]);

    function returnToViews() {
        if (!window.matchMedia("(max-width: 700px)").matches) return;
        const marker = viewStart.current;
        if (marker?.getBoundingClientRect().top < 0) {
            requestAnimationFrame(() => marker.scrollIntoView({ block: "start" }));
        }
    }
    const [profile, setProfile] = useState(null);
    const [conversation, setConversation] = useState(projectId);
    const busy = useRef(false);
    const mounted = useRef(false);
    const projectPath = `workspace/${encodeURIComponent(projectId)}`;
    const briefPath = `briefs/${encodeURIComponent(projectId)}`;
    const sameProject = liveDesk.projectId === projectId;
    const workspace = sameProject ? liveDesk.workspace : null;
    const actor = String(user.id);
    const ownsProject = workspace?.owner === actor;

    useEffect(() => {
        mounted.current = true;
        return () => { mounted.current = false; };
    }, []);

    useEffect(() => {
        if (!ownsProject) return;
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
    }, [briefPath, reloadBrief, ownsProject]);

    const sharedError = sameProject ? liveDesk.error : "";
    const now = liveDesk.checkedAt;
    const messages = workspace?.messages ?? [];
    const ownPresence = availabilityFor(messages, user, now);
    const isOnline = ownPresence === "online";
    const presencePending = pending === "presence";
    const presenceAction = isOnline ? "Go offline" : user.role === "client" ? "Go online & notify" : "Go online";
    const clientPresence = user.role === "developer" ? clientAvailability(messages, now) : null;
    const version = Number(workspace?.version ?? brief?.version);
    const canPost = Boolean(workspace && !sharedError && Number.isInteger(version) && version >= 1);
    const deliverables = brief?.deliverables ?? [];
    const todoCount = ownsProject && brief ? deliverables.filter(({ completed }) => !completed).length
        : workspace?.items.filter(({ delivery }) => delivery !== "done").length;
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
        return run(kind, () => deskRequest(`${projectPath}/actions`, {
            method: "POST", body: { ...body, version },
        }), onSuccess, message);
    }

    function changePresence() {
        const next = isOnline ? "offline" : "online";
        if (next === "offline") setTabPresence(user, projectId, false);
        post("presence", { action: "comment", text: presenceText[next] }, () => setTabPresence(user, projectId, next === "online"),
            next === "online" ? "Live notice posted to project messages." : "Offline notice posted to project messages.");
    }

    function persistDeliverables(nextItems, nextRequirements = brief?.confirmed_requirements ?? [], applyBoardChange) {
        if (!brief?.version || briefError) return;
        run("todo", () => deskRequest(briefPath, {
            method: "PATCH",
            body: { version: brief.version, deliverables: nextItems, confirmed_requirements: nextRequirements },
        }), (updated) => {
            setData((current) => current.brief?.version > updated.version ? current : { brief: updated, briefError: "" });
            applyBoardChange?.();
        }, "Checklist changes saved.");
    }

    function persistBoardStage(index, stage) {
        const target = brief?.delivery_ids?.[index];
        if (!target || !canPost) return;
        post("todo", { action: "progress", target, stage }, ({ brief: updated }) => {
            setData((current) => current.brief?.version > updated.version ? current : { brief: updated, briefError: "" });
        }, "Progress updated.");
    }

    function showChecklistNotice(message, kind) {
        setError(kind === "error" ? message : "");
        setNotice(kind === "error" ? "" : message);
    }

    return (
        <>
            <dialog className="desk-profile-dialog" ref={developerDialog} aria-label="Developer profile" {...dialogDismissal()}>
                <button type="button" className="button button-secondary" aria-label="Close developer profile" onClick={() => closePopup(developerDialog.current)}>Close</button>
                {profile && <>
                    <MemberAvatar member={profile} />
                    <h2>{profile.name || "Developer"}</h2>
                    <p>Developer{profile.email && ` · ${profile.email}`}</p>
                    <Status status={availabilityFor(messages, profile, now)} />
                </>}
            </dialog>
            <div ref={viewStart} className="desk-view-start" />
            <div className="workspace-toolbar desk-view-toolbar">
                <nav className="workspace-index" aria-label="Desk views">
                    {views.map(([id, label]) => (
                        <Link key={id} to={`?project=${encodeURIComponent(projectId)}&view=${id}`}
                            aria-current={view === id ? "page" : undefined}>
                            {label}{id === "todo" && todoCount != null && <span className="desk-count">{todoCount}</span>}
                        </Link>
                    ))}
                </nav>
                <nav className="workspace-index desk-mobile-views" aria-label="Mobile Desk views">
                    {views.map(([id, label, icon]) => (
                        <Link key={id} to={`?project=${encodeURIComponent(projectId)}&view=${id}`}
                            aria-current={view === id ? "page" : undefined} onClick={returnToViews}>
                            <Icon name={icon} />
                            <span>{id === "developers" ? "Developers" : id === "shared" ? "Shared" : label}{id === "todo" && todoCount != null && <span className="desk-count">{todoCount}</span>}</span>
                        </Link>
                    ))}
                </nav>
            </div>
            <div className="desk-context">
                <div className="desk-context-copy">
                    {title && <h2>{title}</h2>}
                    {ownsProject ? <Link to={`/dashboard/${encodeURIComponent(projectId)}`}>Open project brief <Icon name="arrow-up-right" /></Link>
                        : <Link to={`?project=${encodeURIComponent(projectId)}&view=shared`}>View shared brief <Icon name="arrow-up-right" /></Link>}
                </div>
                <div className="desk-presence">
                    {clientPresence && <div><span className="field-label">Client availability</span><Status status={clientPresence} /></div>}
                    <div><span className="field-label">Your availability</span>
                        <Status status={workspace && ownPresence === "unknown" ? "offline" : ownPresence} /></div>
                    <button type="button" className="button button-primary desk-presence-action"
                        aria-label={presencePending ? "Updating availability" : presenceAction}
                        title={presencePending ? undefined : presenceAction}
                        aria-busy={presencePending} onClick={changePresence} disabled={!canPost || Boolean(pending)}>
                        <Icon name={presencePending ? "hourglass-split" : isOnline ? "bell-slash" : "bell"} />
                        <span className="expand-button-label" aria-hidden="true">
                            {presencePending ? "Updating availability…" : presenceAction}
                        </span>
                    </button>
                    <span className="visually-hidden" role="status">{presencePending ? "Updating availability…" : ""}</span>
                </div>
            </div>
            <p className="desk-hint">Stay online while this tab is open, or choose Go offline. Your online notice is posted to project messages.</p>
            {error && <p className="desk-error" role="alert">{error}</p>}
            {notice && <p className="desk-notice" role="status">{notice}</p>}
            {sharedError && <p className="desk-error" role="alert">{sharedError} <button type="button" onClick={liveDesk.refresh}>Retry</button></p>}
            {!messagesView && view !== "todo" && view !== "shared" && <div className="desk-layout">
                <section className="dash-card desk-panel">
                    {view === "developers" && <div className="desk-panel-body">
                        <h2>Active developers</h2>
                        <p>Developers with access to this project.</p>
                        {!workspace && !sharedError && <p role="status">Loading project members…</p>}
                        {workspace && (workspace.developers.length ? (
                            <ul className="desk-rows">{workspace.developers.map((member) => (
                                <li key={member.id || member.email || member.name}>
                                    <MemberAvatar member={member} />
                                    <div><button type="button" className="desk-profile-link" onClick={(event) => {
                                        setProfile(member);
                                        showDialogFrom(developerDialog.current, event.currentTarget);
                                    }}>{member.name || "Developer"}</button>{member.email && member.email !== member.name && <small>{member.email}</small>}</div>
                                    <Status status={availabilityFor(messages, member, now)} />
                                </li>
                            ))}</ul>
                        ) : <p className="desk-empty">No developers are listed for this project yet.</p>)}
                        {ownsProject && <ProjectInvitation projectId={projectId} role={user.role} disabled={!canPost || Boolean(pending)}
                            invite={(email, onSuccess) => post("invite", { action: "invite", invite_email: email || null }, onSuccess, "Invitation ready to share.")} />}
                    </div>}
                    {view === "history" && <div className="desk-panel-body">
                        <h2>History</h2>
                        <p>Review activity and revisit recently opened briefs.</p>
                        <DeskHistory events={workspace?.events ?? []} recentProjects={recentProjects} loaded={Boolean(workspace)} />
                    </div>}
                </section>
            </div>}
            {view === "shared" && <div className="desk-layout">
                <SharedProject projectId={projectId} workspace={workspace} user={user} pending={Boolean(pending)} canPost={canPost} post={post} />
            </div>}
            <div className={view === "todo" ? "desk-layout" : undefined} hidden={view !== "todo"}>
                {ownsProject && briefError && <p className="desk-error" role="alert">{briefError}</p>}
                {(!workspace || (ownsProject && !brief)) && !briefError && !sharedError && <p role="status">Loading deliverables…</p>}
                {ownsProject && brief && <DeliverablesChecklist data={brief} briefId={projectId} boardState={boardState}
                    saving={pending === "todo"} readOnly={!brief.version || Boolean(briefError || (pending && pending !== "todo"))}
                    onStageChange={canPost && brief.delivery_ids?.length === deliverables.length ? persistBoardStage : undefined}
                    saveInFlight={busy} persistDeliverables={persistDeliverables} showNotice={showChecklistNotice} />}
                {workspace && !ownsProject && <div className="dash-card desk-panel">
                    <SharedProgress items={workspace.items} canUpdate={canPost && user.role === "developer"} pending={Boolean(pending)}
                        onProgress={(target, stage) => post("progress", { action: "progress", target, stage }, undefined, "Progress updated.")} />
                </div>}
            </div>
            <div className={messagesView ? "desk-layout desk-messages-view" : "desk-message-dock"} onKeyDown={(event) => {
                if (event.key === "Escape" && messagesOpen && !event.defaultPrevented) {
                    event.preventDefault();
                    toggleMessages();
                }
            }}>
                <section className="dash-card desk-messages" id="desk-messages" ref={messagesPanel}
                    data-open={showConversation} inert={!showConversation} tabIndex={-1} aria-labelledby="desk-messages-title">
                    <header><span className="desk-avatar"><Icon name="chat-left-text" /></span>
                        <div><h2 id="desk-messages-title">Messages</h2><p>Switch between project conversations.</p></div>
                        <a className="desk-mobile-conversation-link" href="#desk-conversation-list"
                            onClick={(event) => {
                                event.preventDefault();
                                const list = document.getElementById("desk-conversation-list");
                                list?.focus({ preventScroll: true });
                                list?.scrollIntoView({ block: "start" });
                            }}>Conversations</a>
                        {!messagesView && <button type="button" className="button button-secondary desk-message-close"
                            aria-label="Close messages" onClick={toggleMessages}><Icon name="x-lg" /></button>}
                    </header>
                    <DeskConversation key={conversation} projectId={conversation} user={user} liveDesk={liveDesk}
                        title={conversation === projectId ? title : projects.find(({ id }) => String(id) === conversation)?.title} />
                    <section id="desk-conversation-list" tabIndex={-1} className="desk-conversations" aria-label="Project conversations">
                        <span className="field-label">Active conversation</span>
                        <strong>{conversation === projectId ? title || "Current project" : projects.find(({ id }) => String(id) === conversation)?.title || "Untitled project"}</strong>
                        <span className="field-label">Other conversations</span>
                        {conversation !== projectId && <ConversationChoice id={projectId} title={title || "Current project"} user={user} liveDesk={liveDesk} onClick={() => setConversation(projectId)} />}
                        {projects.filter(({ id }) => ![projectId, conversation].includes(String(id))).map(({ id, title }) => (
                            <ConversationChoice key={id} id={String(id)} title={title} user={user} liveDesk={liveDesk} onClick={() => setConversation(String(id))} />
                        ))}
                    </section>
                </section>
                {!messagesView && <button ref={messagesTrigger} type="button" className="button button-primary desk-message-trigger"
                    aria-label={messagesOpen ? "Close messages" : "Open messages"} aria-expanded={messagesOpen}
                    aria-controls="desk-messages" onClick={toggleMessages}>
                    <Icon name={messagesOpen ? "x-lg" : "chat-left-text"} />
                </button>}
            </div>
        </>
    );
}

function DeskConversation({ projectId, user, liveDesk, title }) {
    const other = useDeskLive(projectId === liveDesk.projectId ? null : projectId, String(user.id ?? user.email ?? ""));
    const { workspace, error, refresh, checkedAt } = projectId === liveDesk.projectId ? liveDesk : other;
    const [draft, setDraft] = useState("");
    const [attachment, setAttachment] = useState(null);
    const [uploaded, setUploaded] = useState(null);
    const [pending, setPending] = useState(false);
    const [failure, setFailure] = useState("");
    const busy = useRef(false);
    const version = Number(workspace?.version);
    const canSend = !error && Number.isInteger(version) && version >= 1;
    const messages = workspace?.messages ?? [];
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
        <div className="desk-conversation-heading"><strong>{title || "Project conversation"}</strong>
            <ClientIdentity workspace={workspace} checkedAt={checkedAt} />
            <small>Shared with this project’s members.</small>
        </div>
        {(error || failure) && <p className="desk-error" role="alert">{failure || error}</p>}
        <DeskMessages projectId={projectId} messages={messages.filter(({ text }) => text !== presenceHeartbeat)} user={user} ready={Boolean(workspace)} />
        <form className="desk-compose" onSubmit={send}>
            <label htmlFor="desk-message">Message</label>
            <div className="desk-composer-field">
            <textarea id="desk-message" value={draft} onChange={(event) => setDraft(event.target.value)}
                placeholder="Write an update…" rows={3} maxLength={attachment ? 9000 : 10000} disabled={!canSend || pending} data-enter-newline />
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
                    {" "}<button type="button" disabled={pending} onClick={() => { setAttachment(null); setUploaded(null); }}>Remove</button>
                </div>}
            </div>
            </div>
            <button type="submit" className="button button-primary" disabled={!canSend || pending || (!draft.trim() && !attachment)}>
                <Icon name="send" /> {pending ? "Sending…" : "Send message"}
            </button>
        </form>
    </>;
}

function DeskMessages({ projectId, messages, user, ready }) {
    const log = useRef(null);
    const nearBottom = useRef(true);
    const latest = messages.at(-1);
    const latestId = latest?.id;
    const latestIsOwn = Boolean(latest && sameAccount(latest.author, user));

    useEffect(() => {
        if (log.current && (nearBottom.current || latestIsOwn)) log.current.scrollTop = log.current.scrollHeight;
    }, [latestId, latestIsOwn]);

    return (
        <div className="desk-message-log" role="log" aria-label="Project conversation" tabIndex={0} ref={log}
            onScroll={(event) => {
                const panel = event.currentTarget;
                nearBottom.current = panel.scrollHeight - panel.scrollTop - panel.clientHeight < 60;
            }}>
            {messages.length ? messages.map(({ id, author, text, time }) => (
                <div className={`desk-message${sameAccount(author, user) ? " desk-message-own" : ""}`} key={id}>
                    <div><strong>{sameAccount(author, user) ? "You" : author.name || author.email || "Project member"}</strong><MessageTime value={time} /></div>
                    <DeskMessageContent projectId={projectId} text={text} />
                </div>
            )) : <p className="desk-empty">{ready ? "No messages yet. Start the conversation below." : "Project messages will appear here when the workspace loads."}</p>}
        </div>
    );
}

function DeskMessageContent({ projectId, text }) {
    const attachment = readDeskAttachment(text);
    const [error, setError] = useState("");
    if (!attachment) return <p>{text.replace(/^\[Desk availability\] /, "")}</p>;
    return <>
        {attachment.caption && <p>{attachment.caption}</p>}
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

function DeskHistory({ events, recentProjects, loaded }) {
    const latest = events.filter(({ text }) => text !== presenceHeartbeat).reverse().slice(0, 30);
    return (
        <>
            <h3>Project activity</h3>
            {latest.length ? <ul className="desk-rows">{latest.map(({ id, author, text, type, time }) => (
                <li key={id}><span className="desk-avatar"><Icon name="clock-history" /></span>
                    <div><strong>{author.name || author.email || "Project activity"}</strong><small>{text.replace(/^\[Desk availability\] /, "") || type || "Workspace updated"}</small></div>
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
