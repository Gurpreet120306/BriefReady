import LoadingBook, { BookFlipIcon } from "./LoadingBook";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { deskRequest } from "./deskApi";
import { useConversationUnread } from "./deskUnread";
import { directReceiptMessage } from "./useMessagingInbox";
import { MemberAvatar, MessageTime, Status } from "./DeskPeople";
import GuestSignupPrompt from "./GuestSignupPrompt";
import "./DirectMessaging.css";

function useMessagePolling(path, onResult, onError) {
    useEffect(() => {
        if (!path) return;
        const controller = new AbortController();
        const { signal } = controller;
        let timer;

        async function poll() {
            try {
                const result = await deskRequest(path, { signal });
                if (!signal.aborted) onResult(result);
            } catch (error) {
                if (!signal.aborted) onError(error.message);
            } finally {
                if (!signal.aborted) timer = window.setTimeout(poll, 5000);
            }
        }

        void poll();
        return () => {
            controller.abort();
            window.clearTimeout(timer);
        };
    }, [path, onResult, onError]);
}

function mergeMessages(existing, incoming) {
    const merged = new Map([...existing, ...incoming].map((message) => [message.id, message]));
    return [...merged.values()].sort((a, b) => Date.parse(a.sent_at) - Date.parse(b.sent_at)
        || a.id.localeCompare(b.id));
}

export default function DirectMessaging({ user, peerId, selectedContact, onBack, onOpenPeer, selectedPeerId, inboxNavigation, docked = false, active = true }) {
    if (user.is_guest) {
        return <GuestSignupPrompt title="Sign in to use direct messages">
            Sign in to message developers.
        </GuestSignupPrompt>;
    }
    const peer = { ...selectedContact, id: peerId };
    if (!docked) {
        return <div className="message-workspace message-workspace-direct" data-thread={Boolean(peerId)}>
            <DirectInbox user={user} onOpenPeer={onOpenPeer} selectedId={peerId} inboxNavigation={inboxNavigation} />
            {peerId && inboxNavigation && <div className="message-mobile-tabs">{inboxNavigation}</div>}
            {peerId ? <DirectThread key={peerId} peer={peer} user={user} onBack={onBack} active={active} />
                : <div className="message-workspace-empty"><i className="bi bi-chat-dots" aria-hidden="true" />
                    <h3>Choose a conversation</h3><p>Open a chat or find someone by username.</p>
                </div>}
        </div>;
    }
    if (peerId) {
        return <DirectThread key={peerId} peer={peer} user={user} onBack={onBack} docked={docked} active={active} />;
    }
    return <DirectInbox user={user} onOpenPeer={onOpenPeer} docked={docked} selectedId={selectedPeerId} />;
}

function DirectInbox({ user, onOpenPeer, docked, selectedId, inboxNavigation }) {
    const [peer, setPeer] = useState(null);
    const [handle, setHandle] = useState("");
    const [inbox, setInbox] = useState(null);
    const [page, setPage] = useState(1);
    const [inboxError, setInboxError] = useState("");
    const [lookupError, setLookupError] = useState("");
    const [lookingUp, setLookingUp] = useState(false);
    const lookup = useRef(null);
    const recipientId = useId();
    const targetRole = user.role === "client" ? "developer" : "client";

    useMessagePolling(!peer ? `messages?page=${page}` : null, setInbox, setInboxError);
    useEffect(() => () => lookup.current?.abort(), []);

    function openPeer(contact, trigger) {
        if (onOpenPeer) onOpenPeer(contact, trigger);
        else setPeer(contact);
    }

    async function findRecipient(event) {
        event.preventDefault();
        const username = handle.trim().replace(/^@/, "");
        if (!/^[a-z0-9_]{3,30}$/i.test(username) || lookup.current) {
            if (!lookup.current) setLookupError("Enter a valid BriefReady username.");
            return;
        }
        const controller = new AbortController();
        lookup.current = controller;
        setLookingUp(true);
        setLookupError("");
        try {
            const result = await deskRequest(`messages/recipient?username=${encodeURIComponent(username)}`, { signal: controller.signal });
            if (!controller.signal.aborted) {
                openPeer(result);
                setHandle("");
            }
        } catch (error) {
            if (!controller.signal.aborted) setLookupError(error.message);
        } finally {
            if (!controller.signal.aborted) setLookingUp(false);
            lookup.current = null;
        }
    }

    if (peer) return <DirectThread key={peer.id} peer={peer} user={user} docked={docked} onBack={() => {
        setPage(1);
        setInbox(null);
        setInboxError("");
        setPeer(null);
    }} />;

    return <div className={docked ? "direct-messages direct-inbox-docked" : "direct-messages message-inbox"}>
        {!docked && (inboxNavigation || <h3 className="message-pane-title">Inbox</h3>)}
        <div className={docked ? "direct-inbox-tools" : undefined}>
            <form className={docked ? "desk-compose direct-search-form" : "workspace-search-field message-recipient-form"}
                role="search" aria-label="Find a contact" onSubmit={findRecipient}>
                <label htmlFor={recipientId} className="visually-hidden">Search {targetRole} by username</label>
                {!docked && <i className="bi bi-search" aria-hidden="true" />}
                <input id={recipientId} value={handle} type={docked ? "text" : "search"}
                    placeholder={docked ? `${targetRole === "client" ? "Client" : "Developer"} @username` : "Search by username"}
                    maxLength={31} required autoComplete="off" autoCapitalize="none" spellCheck={false}
                    disabled={lookingUp} onChange={(event) => {
                        setHandle(event.target.value);
                        setLookupError("");
                    }} />
                <button type="submit" className="button button-secondary" disabled={lookingUp || !handle.trim()}>
                    {lookingUp ? "Searching…" : docked ? "Search" : "Find"}
                </button>
            </form>
        </div>
        {lookupError && <p className="desk-error" role="alert">{lookupError}</p>}
        {!inbox && (inboxError ? <p className="desk-error" role="alert">{inboxError}</p>
            : <LoadingBook>Loading conversations…</LoadingBook>)}
        {inbox && !inbox.items.length && <p className="desk-empty">No conversations on this page.</p>}
        {inbox && <ul className={docked ? "desk-inbox-list" : "desk-inbox-list message-inbox-scroll"} aria-label="Direct conversations">
            {inbox.items.map(({ peer: contact, latest }) => <li key={contact.id}>
                <button type="button" className="desk-inbox-item direct-conversation-item" aria-current={!docked && String(selectedId) === String(contact.id) ? "true" : undefined}
                    aria-expanded={docked ? String(selectedId) === String(contact.id) : undefined}
                    onClick={(event) => openPeer(contact, event.currentTarget)}>
                    <MemberAvatar member={contact} />
                    <span className="desk-inbox-item-copy"><strong>{contact.name}</strong><span>{latest.text}</span></span>
                    <span className="desk-inbox-item-meta">
                        <MessageTime value={latest.sent_at} />
                        <Status status={contact.online ? "online" : "offline"} />
                    </span>
                </button>
            </li>)}
        </ul>}
        {(page > 1 || inbox?.has_more) && <div className="brief-actions">
            <button className="button button-secondary" type="button" disabled={page === 1}
                onClick={() => { setInbox(null); setPage(page - 1); }}>Previous</button>
            <button className="button button-secondary" type="button" disabled={!inbox?.has_more}
                onClick={() => { setInbox(null); setPage(page + 1); }}>Next</button>
        </div>}
    </div>;
}

function DirectThread({ peer, user, onBack, docked, active = true }) {
    const path = `messages/${encodeURIComponent(peer.id)}`;
    const messageField = useId();
    const [latest, setLatest] = useState(null);
    const [history, setHistory] = useState([]);
    const [olderAvailable, setOlderAvailable] = useState(null);
    const [draft, setDraft] = useState("");
    const [loadError, setLoadError] = useState("");
    const [sendError, setSendError] = useState("");
    const [sending, setSending] = useState(false);
    const [loadingOlder, setLoadingOlder] = useState(false);
    const request = useRef(null);
    const sendingLock = useRef(false);
    const messageLog = useRef(null);
    const oldest = useRef(null);
    const stickyBottom = useRef(true);

    const receiveMessages = useCallback((result) => {
        setLatest(result);
        setHistory((rows) => mergeMessages(rows, result.items));
        setOlderAvailable((previous) => previous ?? result.has_more);
    }, []);
    useMessagePolling(active ? path : null, receiveMessages, setLoadError);

    useEffect(() => {
        const log = messageLog.current;
        if (!log) return;
        if (oldest.current !== null) {
            log.scrollTop += log.scrollHeight - oldest.current;
            oldest.current = null;
        } else if (stickyBottom.current) {
            log.scrollTop = log.scrollHeight;
        }
    }, [history]);

    async function loadOlder() {
        if (!history.length || loadingOlder) return;
        setLoadingOlder(true);
        try {
            const data = await deskRequest(`${path}?before=${encodeURIComponent(history[0].id)}`);
            oldest.current = messageLog.current?.scrollHeight ?? null;
            setHistory((rows) => mergeMessages(rows, data.items));
            setOlderAvailable(data.has_more);
        } catch (error) {
            setSendError(error.message);
        } finally {
            setLoadingOlder(false);
        }
    }

    async function send(event) {
        event.preventDefault();
        const text = draft.trim();
        if (!text || !latest || sendingLock.current) return;
        sendingLock.current = true;
        setSending(true);
        setSendError("");
        request.current ??= { text, request_id: crypto.randomUUID() };

        try {
            const message = await deskRequest(path, { method: "POST", body: request.current });
            stickyBottom.current = true;
            setHistory((rows) => mergeMessages(rows, [message]));
            request.current = null;
            setDraft("");
        } catch (error) {
            setSendError(error.message);
        } finally {
            sendingLock.current = false;
            setSending(false);
        }
    }

    useConversationUnread(`direct:${peer.id}`, user, history.map(directReceiptMessage), active);
    const contact = {
        ...peer,
        ...Object.fromEntries(Object.entries(latest?.peer ?? {}).filter(([, value]) => value != null && value !== "")),
    };
    const phone = contact.phone || contact.phone_number || contact.mobile;

    return <><div className={docked ? "direct-messages direct-thread-docked" : "direct-messages message-thread"}>
        {onBack && <div className={docked ? "brief-actions" : "message-back"}>
            <button type="button" className="button button-secondary" onClick={onBack}>Back to messages</button>
        </div>}
        <div className="direct-message-identity" hidden={docked && !contact.name}>
            {!docked && <MemberAvatar member={contact} />}
            <h3>{contact.name || "Direct message"}{contact.username && <small> @{contact.username}</small>}</h3>
            {typeof contact.online === "boolean" && <Status status={contact.online ? "online" : "offline"} />}
        </div>
        {!latest && (loadError ? <p className="desk-error" role="alert">{loadError}</p>
            : <LoadingBook>Loading messages…</LoadingBook>)}
        {latest && <div ref={messageLog} className="desk-message-log" role="region"
            aria-label="Conversation messages" tabIndex={0} onScroll={(event) => {
                const log = event.currentTarget;
                stickyBottom.current = log.scrollHeight - log.scrollTop - log.clientHeight < 32;
            }}>
            {olderAvailable && <button type="button" className="button button-secondary"
                disabled={loadingOlder} onClick={loadOlder}>{loadingOlder ? <><BookFlipIcon />Loading…</> : "Load older messages"}</button>}
            {!history.length && <p className="desk-empty">Start the conversation below.</p>}
            {history.map(({ id, sender_id, text, sent_at }) => {
                const own = sender_id === String(user.id);
                return <article key={id} className={own ? "desk-message desk-message-own" : "desk-message"}>
                    <div><strong>{own ? "You" : contact.name || "BriefReady member"}</strong>
                        <time dateTime={sent_at}>{new Date(sent_at).toLocaleString()}</time></div>
                    <p>{text}</p>
                </article>;
            })}
        </div>}
        {sendError && <p className="desk-error" role="alert">{sendError}</p>}
        <form className="desk-compose" onSubmit={send}>
            <label htmlFor={messageField}>Message</label>
            <textarea id={messageField} value={draft} maxLength={4000} rows={3} disabled={sending || !latest}
                placeholder="Write a message…" enterKeyHint="send" onChange={(event) => {
                    request.current = null;
                    setDraft(event.target.value);
                }} />
            <button type="submit" className="button button-primary" disabled={sending || !latest || !draft.trim()}>
                {sending && <BookFlipIcon />}{sending ? "Sending…" : "Send message"}
            </button>
        </form>
    </div>
    {!docked && <aside className="message-details" aria-label="Contact details">
        <h3 className="message-pane-title">Contact</h3>
        <div className="message-detail-identity">
            <MemberAvatar member={contact} />
            <strong>{contact.name || "BriefReady member"}</strong>
            {contact.username && <span>@{contact.username}</span>}
        </div>
        <dl className="message-contact-details">
            {contact.email && <div><dt>Email</dt><dd><a href={`mailto:${contact.email}`}>{contact.email}</a></dd></div>}
            {phone && <div><dt>Phone</dt><dd>{phone}</dd></div>}
            {contact.role && <div><dt>Role</dt><dd className="message-contact-role">{contact.role}</dd></div>}
            {typeof contact.online === "boolean" && <div><dt>Availability</dt>
                <dd><Status status={contact.online ? "online" : "offline"} /></dd>
            </div>}
        </dl>
    </aside>}
    </>;
}
