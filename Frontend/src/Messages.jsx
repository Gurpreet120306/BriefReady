import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useOutletContext, useSearchParams } from "react-router-dom";
import { useAuth } from "./authContext";
import { availabilityFor, clientAvailability, deskRequest, isPresenceMessage, listDeskProjects, presenceText, setTabPresence } from "./deskApi";
import DeskConversation from "./DeskConversation";
import DirectMessaging from "./DirectMessaging";
import DeskUnreadCount from "./DeskUnreadCount";
import { MemberAvatar, MessageTime, Status } from "./DeskPeople";
import GuestSignupPrompt from "./GuestSignupPrompt";
import { useConversationUnread } from "./deskUnread";
import { useDeskLive } from "./useDeskLive";
import { readDeskAttachment } from "./deskAttachments";
import { readApprovalMessage } from "./deskApproval";
import "./Desk.css";
import "./Messages.css";

function Icon({ name }) {
    return <i className={"bi bi-" + name} aria-hidden="true" />;
}

function ConversationChoice({ id, title, user, liveDesk, current = false }) {
    const other = useDeskLive(id === liveDesk.projectId ? null : id, String(user.id ?? user.email ?? ""), 12000);
    const source = id === liveDesk.projectId ? liveDesk : other;
    const unread = useConversationUnread(id, user, source.workspace?.messages);
    const latest = source.workspace?.messages.findLast(({ text }) => !isPresenceMessage(text));
    const attachment = latest && readDeskAttachment(latest.text);
    const approval = latest && readApprovalMessage(latest.text);
    const projectTitle = title || source.workspace?.brief?.title || "Untitled project";
    const preview = attachment ? attachment.caption || attachment.name
        : approval ? "Brief approval update" : latest?.text || "Start a conversation";

    return <Link className="message-project-row" aria-current={current ? "page" : undefined}
        to={"/messages?project=" + encodeURIComponent(id)}>
        <MemberAvatar member={{ name: projectTitle }} />
        <span className="message-project-copy"><strong>{projectTitle}</strong><span>{preview}</span></span>
        <span className="message-project-meta"><MessageTime value={latest?.time} /><DeskUnreadCount {...unread} /></span>
    </Link>;
}

export default function Messages() {
    const { user } = useAuth();
    const { lastProjectId, liveDesk, unreadProjects, unreadDirect } = useOutletContext();
    const [params, setParams] = useSearchParams();
    const { state } = useLocation();
    const peerId = params.get("peer");
    const selectedContact = String(state?.messageContact?.id) === peerId ? state.messageContact : undefined;
    const [projects, setProjects] = useState(null);
    const [query, setQuery] = useState("");
    const [error, setError] = useState("");
    const direct = params.get("view") === "direct";
    const project = projects?.find(({ id }) => String(id) === (params.get("project") || lastProjectId));
    const projectId = String(params.get("project") || project?.id || projects?.[0]?.id || "");
    const projectQuery = projectId ? "project=" + encodeURIComponent(projectId) : "";

    useEffect(() => {
        if (direct) return;
        const controller = new AbortController();
        listDeskProjects(controller.signal).then((rows) => {
            if (!controller.signal.aborted) setProjects(rows);
        }).catch(() => {
            if (!controller.signal.aborted) setError("Could not load project conversations.");
        });
        return () => controller.abort();
    }, [direct]);

    function selectPeer(peer) {
        const next = new URLSearchParams(params);
        if (peer) next.set("peer", String(peer.id));
        else next.delete("peer");
        setParams(next, { replace: !peer, state: peer ? { messageContact: peer } : null });
    }

    const messageTypes = [
        { label: "Projects", href: "/messages" + (projectQuery ? "?" + projectQuery : ""), active: !direct, unread: unreadProjects },
        { label: "Direct", href: "/messages?view=direct" + (projectQuery ? "&" + projectQuery : ""), active: direct, unread: unreadDirect },
    ];
    const inboxNavigation = <nav className="message-mode-tabs" aria-label="Message type">
        {messageTypes.map(({ label, href, active, unread }) => (
            <Link key={label} to={href} aria-current={active ? "page" : undefined}
                aria-label={unread ? `${label}, ${unread} unread` : label}>
                {label}
                {unread > 0 && <span className="message-tab-count" aria-hidden="true">{unread > 99 ? "99+" : unread}</span>}
            </Link>
        ))}
    </nav>;

    return <main className="workspace-page desk-page messages-page">
        <header className="messages-page-heading"><h1>Messages</h1></header>
        <section className="desk-messages messages-surface" aria-label={direct ? "Direct messages" : "Project messages"}>
            {direct ? <DirectMessaging key={user.id} user={user} peerId={peerId} selectedContact={selectedContact}
                onOpenPeer={selectPeer} onBack={() => selectPeer(null)} inboxNavigation={inboxNavigation} />
                : projectId ? <ProjectMessages key={projectId} projectId={projectId} user={user}
                    projectTitle={projects?.find(({ id }) => String(id) === projectId)?.title}
                    projects={projects ?? []} liveDesk={liveDesk} messageId={params.get("message")}
                    inboxNavigation={inboxNavigation} query={query} setQuery={setQuery} />
                : <div className="messages-inbox-empty">{inboxNavigation}
                    <p className={error ? "desk-error" : "desk-empty"} role={error ? "alert" : "status"}>
                        {error || (projects ? "No project conversations yet." : "Loading conversations…")}
                    </p>
                </div>}
        </section>
    </main>;
}

function ProjectMessages({ projectId, projectTitle, user, projects, liveDesk, messageId, inboxNavigation, query, setQuery }) {
    const other = useDeskLive(projectId === liveDesk.projectId ? null : projectId, String(user.id));
    const source = projectId === liveDesk.projectId ? liveDesk : other;
    const { workspace, checkedAt, error, refresh } = source;
    const title = workspace?.brief?.title || projectTitle;
    const [presencePending, setPresencePending] = useState(false);
    const [presenceError, setPresenceError] = useState("");
    const lock = useRef(false);
    const messages = workspace?.messages ?? [];
    const ownPresence = availabilityFor(messages, user, checkedAt);
    const isOnline = ownPresence === "online";
    const clientPresence = user.role === "developer" ? clientAvailability(messages, checkedAt) : null;
    const presenceAction = isOnline ? "Go offline" : user.role === "client" ? "Go online & notify" : "Go online";
    const version = Number(workspace?.version);
    const canPost = !error && Number.isInteger(version) && version >= 1;

    async function changePresence() {
        if (!canPost || lock.current) return;
        lock.current = true;
        setPresencePending(true);
        setPresenceError("");
        if (isOnline) setTabPresence(user, projectId, false);
        try {
            await deskRequest("workspace/" + encodeURIComponent(projectId) + "/actions", {
                method: "POST", body: { action: "comment", text: presenceText[isOnline ? "offline" : "online"], version },
            });
            setTabPresence(user, projectId, !isOnline);
        } catch (failure) {
            setPresenceError(failure.message);
        } finally {
            await refresh();
            lock.current = false;
            setPresencePending(false);
        }
    }

    const projectRows = projects.some(({ id }) => String(id) === projectId)
        ? projects : [{ id: projectId, title }, ...projects];
    const filtered = projectRows.filter((project) =>
        (project.title || "Untitled project").toLowerCase().includes(query.trim().toLowerCase()));
    const teammates = new Map();
    for (const member of [...(workspace?.clients ?? []), ...(workspace?.developers ?? []), ...(workspace?.members ?? [])]) {
        const key = member.id || member.email || member.name;
        if (!key) continue;
        const details = Object.fromEntries(Object.entries(member).filter(([, value]) => value != null && value !== ""));
        teammates.set(key, { ...teammates.get(key), ...details });
    }

    return <div className="message-workspace">
        <section className="message-inbox" aria-label="Project conversations">
            {inboxNavigation}
            <label className="workspace-search-field">
                <Icon name="search" />
                <input type="search" aria-label="Search project conversations" placeholder="Search projects"
                    value={query} onChange={(event) => setQuery(event.target.value)} />
            </label>
            <div className="message-inbox-scroll">
                {filtered.map(({ id, title }) => (
                    <ConversationChoice key={id} id={String(id)} title={title} user={user}
                        liveDesk={source} current={String(id) === projectId} />
                ))}
                {!filtered.length && <p className="desk-empty">No matching projects.</p>}
            </div>
        </section>
        <div className="message-thread">
            {user.is_guest ? <GuestSignupPrompt title="Sign in to use project messages">
                Sign in to message developers about this project.
            </GuestSignupPrompt> : <DeskConversation projectId={projectId} user={user} liveDesk={source} title={title}
                fullPage targetMessageId={messageId} readOnlyTarget={Boolean(messageId)} jumpToTarget={Boolean(messageId)} />}
        </div>
        {!user.is_guest && <aside className="message-details message-project-details" aria-label="Project conversation details">
            <h3 className="message-pane-title">Project details</h3>
            <div className="message-detail-identity">
                <span className="desk-avatar"><Icon name="folder2-open" /></span>
                <strong>{title || "Current project"}</strong>
                <Link to={"/dashboard/" + encodeURIComponent(projectId)}>Open project brief <Icon name="arrow-up-right" /></Link>
            </div>
            {teammates.size > 0 && <section className="message-member-list" aria-label="Project members">
                <h4>Members</h4>
                <ul>{[...teammates].map(([key, member]) => <li key={key}>
                    <MemberAvatar member={member} />
                    <div className="message-member-contact">
                        <strong>{member.name || member.email || member.username}</strong>
                        {member.username && <span>@{member.username}</span>}
                        {member.email && member.email !== (member.name || member.email || member.username)
                            && <a href={`mailto:${member.email}`}>{member.email}</a>}
                        {member.phone && <span>{member.phone}</span>}
                    </div>
                </li>)}</ul>
            </section>}
            <div className="desk-presence" role="group" aria-label="Project availability">
                {clientPresence && <div><span className="field-label">Client availability</span><Status status={clientPresence} /></div>}
                <div><span className="field-label">Your availability</span>
                    <Status status={workspace && ownPresence === "unknown" ? "offline" : ownPresence} /></div>
                <button type="button" className="button button-secondary desk-presence-action"
                    aria-busy={presencePending} onClick={changePresence} disabled={!canPost || presencePending}>
                    <Icon name={presencePending ? "hourglass-split" : isOnline ? "bell-slash" : "bell"} />
                    {presencePending ? "Updating availability…" : presenceAction}
                </button>
                {presenceError && <p className="desk-error" role="alert">{presenceError}</p>}
                <span className="visually-hidden" role="status">{presencePending ? "Updating availability…" : ""}</span>
            </div>
        </aside>}
    </div>;
}
