import { closePopup, dialogDismissal, showDialogFrom } from "./popupMotion";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useOutletContext, useSearchParams } from "react-router-dom";
import { useAuth } from "./authContext";
import { availabilityFor, clientAvailability, deskRequest, listDeskProjects, presenceHeartbeat, presenceText, setTabPresence } from "./deskApi";
import { approvalStatus, readApprovalMessage } from "./deskApproval";
import DeskConversation from "./DeskConversation";
import DeskUnreadCount from "./DeskUnreadCount";
import { ClientIdentity, MemberAvatar, MessageTime, Status } from "./DeskPeople";
import { useConversationUnread } from "./deskUnread";
import ProjectPicker from "./ProjectPicker";
import SharedProject, { InvitationDetails, ProjectInvitation, SharedProgress } from "./SharedProject";
import DeliverablesChecklist from "./DeliverablesChecklist";
import useDeliverableBoard from "./useDeliverableBoard";
import { useDeskLive } from "./useDeskLive";
import { resolveProjectCode } from "./projectCode";
import "./Dashboard.css";
import "./Desk.css";

const views = [
    ["developers", "Active developers", "people"],
    ["todo", "To do", "list-check"],
    ["history", "History", "clock-history"],
    ["messages", "Messages", "chat-left-text"],
    ["shared", "Shared project", "people-fill"],
];

const initialBrief = { brief: null, briefError: "" };
const invitationCode = /^([\da-f]{24})\.([\w-]{20,100})$/i;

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
        : views.some(([id]) => id === params.get("view")) ? params.get("view") : "developers";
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
                            if (projects === null && !error) {
                                setCodeError("Wait for the project list to load, then try again.");
                                return;
                            }
                            const result = resolveProjectCode(code, projects ?? []);
                            if (!result.id) {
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
                    view={view} recentProjects={recentProjects} liveDesk={liveDesk} projects={projects ?? []} />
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

function DeskProject({ projectId, projectTitle, user, view, recentProjects, liveDesk, projects }) {
    const [{ brief, briefError }, setData] = useState(initialBrief);
    const [reloadBrief, setReloadBrief] = useState(0);
    const [pending, setPending] = useState("");
    const [notice, setNotice] = useState("");
    const [error, setError] = useState("");
    const developerDialog = useRef(null);
    const viewStart = useRef(null);
    const messagesView = view === "messages";

    function returnToViews() {
        if (!window.matchMedia("(max-width: 700px)").matches) return;
        const marker = viewStart.current;
        if (marker?.getBoundingClientRect().top < 0) {
            requestAnimationFrame(() => marker.scrollIntoView({ block: "start" }));
        }
    }
    const [profile, setProfile] = useState(null);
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
            setDeveloperInviteCode(token ? `${projectId}.${token}` : "");
        }, "Invitation requested.");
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
                            {label}{id === "todo" && todoCount !== null && <span className="desk-count">{todoCount}</span>}{id === "messages" && <DeskUnreadCount {...unread} />}
                        </Link>
                    ))}
                </nav>
                <nav className="workspace-index desk-mobile-views" aria-label="Mobile Desk views">
                    {views.map(([id, label, icon]) => (
                        <Link key={id} to={`?project=${encodeURIComponent(projectId)}&view=${id}`}
                            aria-current={view === id ? "page" : undefined} onClick={returnToViews}>
                            <Icon name={icon} />
                            <span>{id === "developers" ? "Developers" : id === "shared" ? "Shared" : label}{id === "todo" && todoCount !== null && <span className="desk-count">{todoCount}</span>}{id === "messages" && <DeskUnreadCount {...unread} />}</span>
                        </Link>
                    ))}
                </nav>
            </div>
            <div className="desk-context">
                <div className="desk-context-copy">
                    {title && <h2>{title}</h2>}
                    {isCollaborator ? <Link to={`?project=${encodeURIComponent(projectId)}&view=shared`}>View shared brief <Icon name="arrow-up-right" /></Link>
                        : <Link to={`/dashboard/${encodeURIComponent(projectId)}`}>Open project brief <Icon name="arrow-up-right" /></Link>}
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
                        {!isCollaborator && user.role === "client" && <form className="desk-invite" onSubmit={inviteDeveloper}>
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
                        {workspace?.owner === actor && user.role === "developer" && <ProjectInvitation
                            projectId={projectId} role={user.role} disabled={!canPost || Boolean(pending)}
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
                {!isCollaborator && briefError && <p className="desk-error" role="alert">{briefError}</p>}
                {!isCollaborator && !brief && !briefError && <p role="status">Loading deliverables…</p>}
                {!isCollaborator && brief && <DeliverablesChecklist data={brief} briefId={projectId} boardState={boardState}
                    saving={pending === "todo"} readOnly={!brief.version || Boolean(briefError || (pending && pending !== "todo"))}
                    onStageChange={canPost && brief.delivery_ids?.length === deliverables.length ? persistBoardStage : undefined}
                    saveInFlight={busy} persistDeliverables={persistDeliverables} showNotice={showChecklistNotice} />}
                {isCollaborator && <div className="dash-card desk-panel">
                    <SharedProgress items={workspace.items} canUpdate={canPost && user.role === "developer"} pending={Boolean(pending)}
                        onProgress={(target, stage) => post("progress", { action: "progress", target, stage }, undefined, "Progress updated.")} />
                </div>}
            </div>
            {messagesView && <div className="desk-layout desk-messages-view">
                <section className="dash-card desk-messages" id="desk-messages" aria-labelledby="desk-messages-title">
                    <header><span className="desk-avatar"><Icon name="chat-left-text" /></span>
                        <div><h2 id="desk-messages-title">Messages</h2><p>Switch between project conversations.</p></div>
                        <a className="desk-mobile-conversation-link" href="#desk-conversation-list"
                            onClick={(event) => {
                                event.preventDefault();
                                const list = document.getElementById("desk-conversation-list");
                                list?.focus({ preventScroll: true });
                                list?.scrollIntoView({ block: "start" });
                            }}>Conversations</a>
                    </header>
                    <DeskConversation projectId={projectId} user={user} liveDesk={liveDesk} title={title} />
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
