import { API_BASE_URL } from "./briefApi";

const stores = new Map();
const keys = id => ({
    revision: "briefready-revision:" + id,
    board: "briefready-deliverable-board-" + id,
    answers: "briefready-clarification-answers-" + id,
});

async function request(id, path = "", method = "GET", body) {
    const response = await fetch(API_BASE_URL + "/api/v1/workspace/" + encodeURIComponent(id) + path, {
        credentials: "include", method,
        ...(body && {headers: {"Content-Type":"application/json"}, body: JSON.stringify(body)}),
    });
    const value = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(typeof value.detail === "string" ? value.detail : "Project sync failed. Reload and try again.");
    return value;
}

export async function openWorkspace(id, active) {
    await stores.get(id)?.pending;
    const data = await request(id);
    if (!active()) return;
    const store = {seq:data.seq, pending: Promise.resolve(), cache:{...data.ui}};
    stores.set(id,store);
    for (const [section,name] of Object.entries(keys(id))) {
        const local = localStorage.getItem(name);
        const value = JSON.parse(data.ui[section] ?? local ?? "{}");
        if (section === "revision" && (data.ui.revision || data.fresh.length)) value.freshSuggestions = data.fresh;
        localStorage.setItem(name,JSON.stringify(value));
        if (local && !data.ui[section]) await saveSection(id,section,value);
    }
}

function queue(id,path,method,body) {
    const store = stores.get(id);
    if (!store) return Promise.reject(new Error("Open the project first."));
    const result = store.pending.then(async () => {
        if (store.failed) throw store.failed;
        const data = await request(id,path,method,{...body,seq:store.seq});
        store.seq = data.seq;
        return data;
    });
    store.pending = result.catch(error => {
        if (!path || error.message.includes("Reload")) {
            store.failed = error;
            window.dispatchEvent(new CustomEvent("workspace-error",{detail:{id,message:error.message}}));
        }
    });
    return result;
}

export function saveSection(id,section,value) {
    const store = stores.get(id);
    if (!store) return Promise.resolve();
    const raw = JSON.stringify(value);
    if (store.cache[section] === raw) return store.pending;
    store.cache[section] = raw;
    return queue(id,"","PUT",{section,value:JSON.parse(raw)});
}

export function patchChecklist(id, body) {
    const store = stores.get(id);
    const operation = store.pending.then(async () => {
        if (store.failed) throw store.failed;
        const response = await fetch(API_BASE_URL + "/api/v1/briefs/" + encodeURIComponent(id), {
            method:"PATCH", credentials:"include", headers:{"Content-Type":"application/json"},
            body:JSON.stringify(body)
        });
        const value = await response.json();
        if (!response.ok) throw new Error(value.detail || "Checklist could not be saved.");
        store.seq += 1;
        return value;
    });
    store.pending = operation.catch(() => {});
    return operation;
}

export function getIdeas(id,brief,previous,count) {
    return queue(id,"/ideas","POST",{brief,previous,count});
}
