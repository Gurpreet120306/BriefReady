export default function UnreadCount({ count, mentioned }) {
    if (!count) return null;
    const label = `${count} unread ${count === 1 ? "message" : "messages"}${mentioned ? ", including a mention or approval request for you" : ""}`;
    return <span className="desk-count desk-unread-count" aria-label={label}>
        {mentioned && <span aria-hidden="true">@</span>}{count > 99 ? "99+" : count}
    </span>;
}

