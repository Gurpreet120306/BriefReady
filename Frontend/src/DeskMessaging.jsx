import LoadingBook from "./LoadingBook";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { Link } from "react-router-dom";
import DeskConversation from "./DeskConversation";
import DirectMessaging from "./DirectMessaging";
import { MemberAvatar } from "./DeskPeople";
import DeskUnreadCount from "./DeskUnreadCount";
import { approvalStatus, readApprovalMessage } from "./deskApproval";
import { readDeskAttachment } from "./deskAttachments";
import { deskRequest, isPresenceMessage, listDeskProjects, readDeskWorkspace } from "./deskApi";
import { deskUnreadSummary, readDeskReceipt, subscribeDeskReceipts } from "./deskUnread";
import "./DeskMessaging.css";

const sideBySideQuery = "(min-width: 960px)";
const emptyInbox = { entries: [], ready: false, error: "" };
const shortDate = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
const shortTime = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });

function subscribeToInboxLayout(callback) {
    const media = window.matchMedia(sideBySideQuery);
    media.addEventListener("change", callback);
    return () => media.removeEventListener("change", callback);
}

function isSideBySide() {
    return window.matchMedia(sideBySideQuery).matches;
}

function Icon({ name }) {
    return <i className={`bi bi-${name}`} aria-hidden="true" />;
}

function previewText(message) {
    if (!message) return "";
    const attachment = readDeskAttachment(message.text);
    if (attachment) return attachment.caption || attachment.name;
    const approval = readApprovalMessage(message.text);
    if (approval?.kind === "request") return `Approval requested · ${approval.title}`;
    if (approval?.kind === "decision") return approvalStatus(approval.status);
    return message.text;
}

function inboxTime(value) {
    const date = new Date(value || "");
    if (Number.isNaN(date.getTime())) return "";
    return (date.toDateString() === new Date().toDateString() ? shortTime : shortDate).format(date);
}

function projectInitials(title) {
    return title.trim().split(/\s+/).slice(0, 2).map((word) => [...word][0]).join("").toUpperCase();
}

function useMessagingInbox() {
    const [inbox, setInbox] = useState(emptyInbox);
    useEffect(() => {
        const controller = new AbortController();
        const { signal } = controller;
        let timer;
        let loading = false;

        async function load() {
            if (loading || document.hidden || signal.aborted) return;
            window.clearTimeout(timer);
            loading = true;
            try {
                const projects = await listDeskProjects(signal);
                const entries = [];
                for (let index = 0; index < projects.length && !signal.aborted; index += 6) {
                    const batch = projects.slice(index, index + 6);
                    const snapshots = await Promise.allSettled(batch.map(({ id }) =>
                        deskRequest(`workspace/${encodeURIComponent(id)}`, { signal })));
                    batch.forEach((project, offset) => {
                        const result = snapshots[offset];
                        const workspace = result.status === "fulfilled" ? readDeskWorkspace(result.value) : null;
                        const messages = workspace?.messages.filter(({ text }) => !isPresenceMessage(text)) ?? [];
                        entries.push({ project, workspace, messages, unavailable: !workspace, checkedAt: Date.now() });
                    });
                }
                if (!signal.aborted) setInbox({ entries, ready: true, error: "" });
            } catch {
                if (!signal.aborted) setInbox((previous) => ({ ...previous, ready: true, error: "Could not load your conversations." }));
            } finally {
                loading = false;
                if (!signal.aborted) timer = window.setTimeout(load, 20000);
            }
        }

        void load();
        document.addEventListener("visibilitychange", load);
        return () => {
            controller.abort();
            window.clearTimeout(timer);
            document.removeEventListener("visibilitychange", load);
        };
    }, []);
    return inbox;
}

export default function DeskMessaging({ user, liveDesk }) {
    const [open, setOpen] = useState(false);
    const [choosingUpdate, setChoosingUpdate] = useState(false);
    const [direct, setDirect] = useState(false);
    const [selected, setSelected] = useState(null);
    const [targetMessageId, setTargetMessageId] = useState(null);
    const [readingUpdate, setReadingUpdate] = useState(false);
    const [directPeer, setDirectPeer] = useState(null);
    const [threadOpen, setThreadOpen] = useState(false);
    const [search, setSearch] = useState("");
    const [filter, setFilter] = useState("all");
    const panelId = useId();
    const threadId = useId();
    const dock = useRef(null);
    const launcher = useRef(null);
    const inboxHeading = useRef(null);
    const threadHeading = useRef(null);
    const threadPanel = useRef(null);
    const rowTrigger = useRef(null);
    const wide = useSyncExternalStore(subscribeToInboxLayout, isSideBySide);
    const conversation = direct ? directPeer : selected;
    const visibleThread = open && threadOpen && Boolean(conversation);
    const visibleInbox = open && (wide || !visibleThread);
    const inbox = useMessagingInbox();
    const receiptSnapshot = useSyncExternalStore(subscribeDeskReceipts, () => JSON.stringify(
        inbox.entries.map(({ project }) => readDeskReceipt(String(project.id), user)),
    ));
    const receipts = JSON.parse(receiptSnapshot);
    const query = search.trim().toLowerCase();
    const entries = inbox.entries.map((entry, index) => {
        const { project } = entry;
        const live = liveDesk.projectId === String(project.id) && liveDesk.checkedAt >= entry.checkedAt
            ? liveDesk.workspace : null;
        const messages = live?.messages.filter(({ text }) => !isPresenceMessage(text)) ?? entry.messages;
        const latest = messages.at(-1);
        const unread = deskUnreadSummary(messages, user, receipts[index]);
        return { ...entry, workspace: live ?? entry.workspace, messages, latest, unread };
    }).sort((a, b) => (Date.parse(b.latest?.time || b.project.updated_at) || 0)
        - (Date.parse(a.latest?.time || a.project.updated_at) || 0));
    const filtered = entries.filter(({ project, workspace, messages, unread }) => {
        if (filter === "unread" && !unread.count) return false;
        if (!query) return true;
        return (project.title || "Untitled project").toLowerCase().includes(query)
            || [...(workspace?.clients ?? []), ...(workspace?.developers ?? [])]
                .some(({ name, email }) => `${name} ${email}`.toLowerCase().includes(query))
            || messages.some((message) => previewText(message).toLowerCase().includes(query));
    });
    const total = entries.reduce((count, entry) => count + entry.unread.count, 0);
    const deliverableUpdates = entries.flatMap(({ project, unread }) =>
        unread.deliverableUpdates.map((message) => ({ project, message })))
        .sort((a, b) => Date.parse(b.message.time) - Date.parse(a.message.time));

    useEffect(() => {
        if (!open) return;
        if (visibleThread) {
            threadHeading.current?.focus({ preventScroll: true });
        } else {
            const previousRow = rowTrigger.current;
            (previousRow?.isConnected ? previousRow : inboxHeading.current)?.focus({ preventScroll: true });
        }
    }, [open, conversation, visibleThread]);

    useEffect(() => {
        if (!open) return;

        function dismissOutside(event) {
            if (!event.composedPath().includes(dock.current)) {
                setChoosingUpdate(false);
                setOpen(false);
            }
        }

        document.addEventListener("click", dismissOutside, true);
        return () => document.removeEventListener("click", dismissOutside, true);
    }, [open]);

    function close() {
        setChoosingUpdate(false);
        setOpen(false);
        requestAnimationFrame(() => launcher.current?.focus({ preventScroll: true }));
    }

    function selectConversation(event, project) {
        rowTrigger.current = event.currentTarget;
        if (visibleThread && !direct && String(selected?.id) === String(project.id)) {
            closeThread();
            return;
        }
        setTargetMessageId(null);
        setReadingUpdate(false);
        setSelected(project);
        setThreadOpen(true);
    }

    const selectedId = selected && String(selected.id);

    function openUpdate(project, messageId) {
        rowTrigger.current = null;
        setChoosingUpdate(false);
        setTargetMessageId(messageId);
        setReadingUpdate(true);
        setSelected(project);
        setDirect(false);
        setThreadOpen(true);
        setOpen(true);
    }

    function openDeliverableUpdates() {
        if (deliverableUpdates.length > 1) {
            rowTrigger.current = null;
            setThreadOpen(false);
            setChoosingUpdate(true);
            setOpen(true);
            return;
        }
        const update = deliverableUpdates[0];
        if (update) openUpdate(update.project, update.message.id);
    }

    function closeThread() {
        if (!direct && readingUpdate && deliverableUpdates.length) setChoosingUpdate(true);
        setThreadOpen(false);
    }
    const threadTitle = direct ? directPeer?.name || "Direct message" : selected?.title || "Project conversation";
    const threadPageLink = direct
        ? directPeer && `/messages?view=direct&peer=${encodeURIComponent(directPeer.id)}`
        : selectedId && `/messages?project=${encodeURIComponent(selectedId)}`;

    return (
        <aside ref={dock} className="desk-inbox-dock" aria-label="Workspace messaging" onKeyDown={(event) => {
            if (!open || event.key !== "Escape" || event.defaultPrevented) return;
            event.preventDefault();
            if (threadPanel.current?.contains(event.target)) closeThread();
            else close();
        }}>
            <section id={panelId} className="desk-inbox" aria-label="Messaging inbox"
                data-open={visibleInbox} inert={!visibleInbox}>
                <header className="desk-inbox-header">
                    <MemberAvatar member={user} />
                    <h2 ref={inboxHeading} tabIndex={-1}>{choosingUpdate ? "Unread deliverable updates" : "Messages"}</h2>
                    <Link to={direct ? "/messages?view=direct" : "/messages"} className="desk-inbox-icon" title="Open Messages page"
                        aria-label="Open Messages page" onClick={close}><Icon name="box-arrow-up-right" /></Link>
                    <button type="button" className="desk-inbox-icon" aria-label="Collapse messaging" onClick={close}>
                        <Icon name="chevron-down" />
                    </button>
                </header>
                {choosingUpdate ? <div className="desk-inbox-scroll">
                    <div className="desk-inbox-filters">
                        <button type="button" onClick={() => { setDirect(false); setChoosingUpdate(false); }}>Back to inbox</button>
                    </div>
                    {deliverableUpdates.length ? <ul className="desk-inbox-list" aria-label="Unread deliverable updates">
                        {deliverableUpdates.map(({ project, message }) => (
                            <li key={JSON.stringify([project.id, message.id])}>
                                <button type="button" className="desk-inbox-item" data-unread="true"
                                    onClick={() => openUpdate(project, message.id)}>
                                    <span className="desk-inbox-initials" aria-hidden="true">{projectInitials(project.title || "Project")}</span>
                                    <span className="desk-inbox-item-copy">
                                        <strong>{project.title || "Untitled project"}</strong>
                                        <span>{message.text.split("\n", 1)[0]}</span>
                                    </span>
                                    <span className="desk-inbox-item-meta"><time dateTime={message.time}>{inboxTime(message.time)}</time></span>
                                </button>
                            </li>
                        ))}
                    </ul> : <p className="desk-inbox-status">No unread deliverable updates.</p>}
                </div> : <>
                <div className="desk-inbox-filters desk-inbox-tabs" role="group" aria-label="Message type">
                    <button type="button" aria-pressed={!direct}
                        onClick={() => { setThreadOpen(false); setDirect(false); }}>Projects</button>
                    <button type="button" aria-pressed={direct}
                        onClick={() => { setThreadOpen(false); setDirect(true); }}>Direct</button>
                </div>
                {direct ? <div className="desk-inbox-scroll">{open && <DirectMessaging user={user} docked
                    selectedPeerId={visibleThread ? directPeer?.id : undefined} onOpenPeer={(peer, trigger) => {
                        rowTrigger.current = trigger;
                        if (visibleThread && String(directPeer?.id) === String(peer.id)) closeThread();
                        else {
                            setDirectPeer(peer);
                            setThreadOpen(true);
                        }
                    }} />}</div> : <>
                <label className="desk-inbox-search">
                    <Icon name="search" />
                    <input type="search" aria-label="Search conversations and messages"
                        placeholder="Search conversations" value={search} onChange={(event) => setSearch(event.target.value)} />
                </label>
                <div className="desk-inbox-filters" role="group" aria-label="Conversation filter">
                    <button type="button" aria-pressed={filter === "all"} onClick={() => setFilter("all")}>All</button>
                    <button type="button" aria-pressed={filter === "unread"} onClick={() => setFilter("unread")}>Unread</button>
                    {deliverableUpdates.length > 0 &&
                        <button type="button" onClick={openDeliverableUpdates}>Deliverable updates</button>}
                </div>
                <div className="desk-inbox-scroll">
                    {inbox.error && <p className="desk-inbox-status" role="alert">{inbox.error}</p>}
                    {!inbox.ready && <LoadingBook className="desk-inbox-status">Loading conversations…</LoadingBook>}
                    {inbox.ready && !inbox.error && !filtered.length && <p className="desk-inbox-status">
                        {query ? "No conversations match your search." : filter === "unread" ? "You’re caught up." : "Project conversations will appear here."}
                    </p>}
                    {filtered.length > 0 && <ul className="desk-inbox-list" aria-label="Project conversations">
                        {filtered.map(({ project, latest, unread, unavailable, workspace }) => {
                            const title = project.title || "Untitled project";
                            const time = inboxTime(latest?.time);
                            const copy = previewText(latest);
                            const sender = latest?.author?.name;
                            return <li key={project.id}>
                                <button type="button" className="desk-inbox-item" data-unread={Boolean(unread.count)}
                                    aria-expanded={visibleThread && String(project.id) === selectedId} aria-controls={threadId}
                                    onClick={(event) => selectConversation(event, project)}>
                                    <span className="desk-inbox-initials" aria-hidden="true">{projectInitials(title)}</span>
                                    <span className="desk-inbox-item-copy">
                                        <strong>{title}</strong>
                                        <span>{copy ? `${sender ? `${sender}: ` : ""}${copy}`
                                            : unavailable && !workspace ? "Conversation unavailable" : "Start a conversation"}</span>
                                    </span>
                                    <span className="desk-inbox-item-meta">
                                        {time && <time dateTime={latest.time}>{time}</time>}
                                        <DeskUnreadCount {...unread} />
                                    </span>
                                </button>
                            </li>;
                        })}
                    </ul>}
                </div>
                </>}
                </>}
            </section>

            <section id={threadId} ref={threadPanel} className="desk-inbox desk-inbox-chat" aria-label={direct ? "Direct conversation" : "Project conversation"}
                data-open={visibleThread} inert={!visibleThread}>
                {conversation && <>
                    <header className="desk-inbox-header">
                        {wide ? (direct ? <MemberAvatar member={directPeer} />
                            : <span className="desk-inbox-initials" aria-hidden="true">{projectInitials(threadTitle)}</span>)
                            : <button type="button" className="desk-inbox-icon" aria-label="Back to conversations"
                                onClick={closeThread}><Icon name="arrow-left" /></button>}
                        <h2 ref={threadHeading} tabIndex={-1}>{threadTitle}</h2>
                        <Link to={threadPageLink} className="desk-inbox-icon" title="Open conversation on Messages page"
                            aria-label="Open conversation on Messages page" onClick={close}><Icon name="box-arrow-up-right" /></Link>
                        {wide && <button type="button" className="desk-inbox-icon" aria-label="Close conversation"
                            onClick={closeThread}><Icon name="x-lg" /></button>}
                    </header>
                    <div key={direct ? directPeer.id : selectedId} className="desk-inbox-thread">
                        {direct ? <DirectMessaging user={user} peerId={directPeer.id} docked active={visibleThread} />
                            : <DeskConversation projectId={selectedId} user={user} liveDesk={liveDesk}
                                title={selected.title} active={visibleThread} targetMessageId={targetMessageId} readOnlyTarget={readingUpdate} />}
                    </div>
                </>}
            </section>

            {!open && <button type="button" ref={launcher} className="desk-inbox-launcher"
                aria-expanded={false} aria-controls={panelId} onClick={() => setOpen(true)}
                aria-label={total ? `Messages, ${total} unread ${total === 1 ? "message" : "messages"}` : undefined}>
                <Icon name="chat-square-text" /> Messages
                {total > 0 && <span className="desk-inbox-launcher-count" aria-hidden="true">{total > 99 ? "99+" : total}</span>}
                <Icon name="chevron-up" />
            </button>}
        </aside>
    );
}
