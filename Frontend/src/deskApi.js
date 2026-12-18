import { API_BASE_URL } from "./briefApi";

const LEGACY_PRESENCE_WINDOW = 30 * 60 * 1000;
const PRESENCE_WINDOW = 3 * 60 * 1000;
const legacyOnline = "[Desk availability] Online and available for the next 30 minutes.";
export const presenceHeartbeat = "[Desk heartbeat]";
export const presenceText = {
    online: "[Desk availability] Online now.",
    offline: "[Desk availability] Offline.",
};

export function isPresenceMessage(text) {
    return [presenceText.online, presenceText.offline, legacyOnline, presenceHeartbeat].includes(text);
}

export async function deskRequest(path, { signal, body, method = "GET" } = {}) {
    const response = await fetch(`${API_BASE_URL}/api/v1/${path}`, {
        signal, method, credentials: "include",
        ...(method === "GET" && { cache: "no-store" }),
        ...(body !== undefined && {
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
        }),
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result) {
        const error = new Error(response.status === 409
            ? "The project changed. Desk will refresh so you can try again."
            : typeof result?.detail === "string" ? result.detail : "Could not reach the project workspace.");
        error.status = response.status;
        throw error;
    }
    return result;
}

export async function listDeskProjects(signal) {
    const projects = new Map();
    let endpoint = "workspace";
    for (let page = 1; ; page++) {
        let result;
        try {
            result = await deskRequest(`${endpoint}?page=${page}`, { signal });
        } catch (failure) {
            if (page !== 1 || failure.status !== 404) throw failure;
            endpoint = "briefs";
            result = await deskRequest(`${endpoint}?page=${page}`, { signal });
        }
        const previousCount = projects.size;
        for (const project of result.items ?? []) {
            if (project.id != null) projects.set(String(project.id), project);
        }
        if (!result.has_more || projects.size === previousCount) return [...projects.values()];
    }
}

const asList = (value) => Array.isArray(value) ? value : [];

function person(value = {}) {
    if (typeof value === "string") {
        const email = value.includes("@") ? value : "";
        return { id: "", name: value, email, role: "" };
    }
    return {
        id: String(value?.id ?? value?.user_id ?? value?.account_id ?? ""),
        name: value?.name || value?.display_name || value?.email || "",
        email: value?.email || "",
        username: value?.username || "",
        role: value?.role || "",
        phone: value?.phone || value?.phone_number || value?.mobile || "",
        photo: value?.avatar_url || value?.photo_url || value?.picture || value?.photo || "",
    };
}

function eventRecord(item, index) {
    const source = item.author ?? item.actor ?? item.user ?? item.created_by ?? item.by;
    const actor = typeof source === "string" && /^[\da-f]{24}$/i.test(source) ? { id: source } : person(source);
    const text = item.text ?? item.message ?? item.comment ?? item.content ?? "";
    return {
        id: String(item.id ?? `event-${index}`),
        text: typeof text === "string" ? text : "",
        deliverableReviewId: item.deliverable_review_id,
        deliverableDecisionId: item.deliverable_decision_id,
        type: item.action ?? item.type ?? item.kind ?? "",
        time: item.created_at ?? item.createdAt ?? item.timestamp ?? item.at ?? item.date ?? "",
        author: {
            id: String(item.author_id ?? item.actor_id ?? item.user_id ?? actor.id),
            name: item.author_name ?? item.actor_name ?? actor.name ?? "",
            email: item.author_email ?? item.actor_email ?? actor.email ?? "",
            role: item.author_role ?? item.actor_role ?? actor.role ?? "",
        },
    };
}

export function readDeskWorkspace(payload) {
    const data = payload.workspace ?? payload;
    const collaboration = data.collaboration ?? data;
    const history = asList(data.history ?? payload.history);
    const activity = asList(collaboration.activity ?? collaboration.events ?? collaboration.actions ?? data.activity);
    const comments = asList(collaboration.comments ?? collaboration.messages ?? data.comments);
    const members = asList(collaboration.members ?? collaboration.collaborators ?? data.members).map((member) => {
        const memberInfo = person(member.user ?? member.account ?? member);
        return { ...memberInfo, role: member.role || memberInfo.role };
    });

    function withMember(event) {
        const member = members.find((candidate) => sameAccount(event.author, candidate));
        return member ? {
            ...event,
            author: {
                id: event.author.id || member.id,
                email: event.author.email || member.email,
                name: member.name || event.author.name,
                role: member.role || event.author.role,
            },
        } : event;
    }

    const events = (activity.length ? activity : history).map(eventRecord).map(withMember);
    const messages = (comments.length ? comments.map(eventRecord).map(withMember) : events.filter(({ type }) => type === "comment" || type === "message"))
        .filter(({ text }) => text)
        .sort((a, b) => (Date.parse(a.time) || 0) - (Date.parse(b.time) || 0));
    const developers = new Map();
    [...members.filter(({ role }) => role === "developer"), ...asList(collaboration.developers ?? data.developers).map(person)]
        .filter(({ id, email, name }) => id || email || name)
        .forEach((member) => developers.set(member.id || member.email || member.name, member));

    const clients = new Map();
    const listedClients = asList(collaboration.clients ?? data.clients);
    [...members.filter(({ role }) => role === "client"), ...listedClients.map(person), person(data.client)]
        .filter(({ id, email, name }) => id || email || name)
        .forEach((member) => clients.set(member.id || member.email || member.name, { ...member, role: "client" }));

    return {
        version: data.version ?? payload.version ?? data.brief?.version ?? data.project?.version,
        owner: payload.owner ?? data.owner,
        brief: data.brief ?? payload.brief,
        sharedBrief: data.shared_brief ?? payload.shared_brief,
        members,
        items: asList(data.items ?? payload.items),
        changes: asList(data.changes ?? payload.changes),
        answers: asList(data.answers ?? payload.answers),
        developers: [...developers.values()],
        clients: [...clients.values()],
        messages,
        events,
    };
}

export function sameAccount(first, second) {
    return Boolean(
        (first.id && second.id != null && String(first.id) === String(second.id))
        || (first.email && second.email && first.email.toLowerCase() === second.email.toLowerCase())
    );
}

export function availabilityFor(messages, account, now) {
    const update = messages.findLast(({ author, text }) =>
        sameAccount(author, account) && isPresenceMessage(text)
    );
    if (!update) return "unknown";
    const age = now - Date.parse(update.time);
    return update.text !== presenceText.offline && age >= -60000 && age < (update.text === legacyOnline ? LEGACY_PRESENCE_WINDOW : PRESENCE_WINDOW) ? "online" : "offline";
}

function latestClientAvailability(messages) {
    return messages.findLast(({ author, text }) =>
        author.role === "client" && [presenceText.online, presenceText.offline, legacyOnline].includes(text)
    );
}

export function clientAvailability(messages, now) {
    const update = latestClientAvailability(messages);
    return update ? availabilityFor(messages, update.author, now) : "unknown";
}

export function liveClientNotice(messages, now) {
    const update = latestClientAvailability(messages);
    return update && update.text !== presenceText.offline && availabilityFor(messages, update.author, now) === "online"
        ? update
        : null;
}

export const tabPresenceKey = (user) => `briefready:tab-presence:${user.id ?? user.email}`;

export function setTabPresence(user, projectId, online) {
    try {
        const storageKey = tabPresenceKey(user);
        const projects = new Set(JSON.parse(sessionStorage.getItem(storageKey) || "[]"));
        if (online) projects.add(projectId);
        else projects.delete(projectId);
        sessionStorage.setItem(storageKey, JSON.stringify([...projects]));
    } catch {
        // The latest successful presence update will expire on its own.
    }
}

