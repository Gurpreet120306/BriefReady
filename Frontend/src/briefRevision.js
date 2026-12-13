import { saveSection } from "./workspace";
export function readBriefRevision(id) {
    if (!id) return {};
    try {
        return JSON.parse(localStorage.getItem(`briefready-revision:${id}`)) || {};
    } catch {
        return {};
    }
}

export function saveBriefRevision(id, changes) {
    const revision = { ...readBriefRevision(id), ...changes };
    if (id) localStorage.setItem(`briefready-revision:${id}`, JSON.stringify(revision));
    if (id) saveSection(id,"revision",revision);
    return revision;
}
