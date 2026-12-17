import { useState } from "react";
import { availabilityFor } from "./deskApi";

const dateLabel = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

function Icon({ name }) {
    return <i className={`bi bi-${name}`} aria-hidden="true" />;
}

export function Status({ status }) {
    const label = { online: "Online", offline: "Offline", unknown: "Status unknown" }[status];
    return <span className={`desk-status desk-status-${status}`}><span aria-hidden="true" />{label}</span>;
}

export function MemberAvatar({ member }) {
    const name = member?.name || member?.email || "";
    const [failedPhoto, setFailedPhoto] = useState("");
    const photo = typeof member?.photo === "string" && /^(https?:\/\/|data:image\/(png|jpeg|webp);base64,)/i.test(member.photo) ? member.photo : "";
    return <span className="desk-avatar desk-member-avatar" aria-hidden="true">
        {photo && photo !== failedPhoto ? <img src={photo} alt="" referrerPolicy="no-referrer"
            onError={() => setFailedPhoto(photo)} /> : name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || <Icon name="person" />}
    </span>;
}

export function ClientIdentity({ workspace, checkedAt }) {
    const messages = workspace?.messages ?? [];
    const client = workspace?.clients.find((member) => availabilityFor(messages, member, checkedAt) === "online") ?? workspace?.clients[0];
    return <span className="desk-client-identity">
        <MemberAvatar member={client} />
        <span><strong>{client?.name || client?.email || "Project client"}</strong>
            <Status status={client ? availabilityFor(messages, client, checkedAt) : "unknown"} />
        </span>
    </span>;
}

export function MessageTime({ value }) {
    if (!value || !Number.isFinite(Date.parse(value))) return null;
    return <time dateTime={value}>{dateLabel.format(new Date(value))}</time>;
}

