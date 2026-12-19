export const API_BASE_URL = import.meta.env?.VITE_API_URL || "";
export const MAX_REQUEST_LENGTH = 20000;

let preparedBrief;

async function fetchWorkspaceBrief(id) {
    const response = await fetch(`${API_BASE_URL}/api/v1/briefs/${encodeURIComponent(id)}`, {
        credentials: "include",
        cache: "no-store",
    });
    const brief = await response.json().catch(() => null);
    if (!response.ok || brief?.id !== id) {
        throw new Error(typeof brief?.detail === "string" ? brief.detail : `Couldn’t load this brief (${response.status}).`);
    }
    return brief;
}

function preparedFor(account, id) {
    return account && preparedBrief?.account === account && preparedBrief.id === id
        && preparedBrief.expires > Date.now();
}

export function prepareWorkspaceBrief(account, id, brief) {
    if (!account || !id || (!brief && preparedFor(account, id))) return;
    const entry = { account, id, expires: Date.now() + 8000, result: brief ? Promise.resolve(brief) : fetchWorkspaceBrief(id) };
    preparedBrief = entry;
    entry.result.catch(() => {
        if (preparedBrief === entry) preparedBrief = undefined;
    });
}

export function loadWorkspaceBrief(account, id) {
    if (!preparedFor(account, id)) return fetchWorkspaceBrief(id);
    const { result } = preparedBrief;
    preparedBrief = undefined;
    return result.catch(() => fetchWorkspaceBrief(id));
}

export async function saveBriefClarifications(brief, answers) {
    const response = await fetch(`${API_BASE_URL}/api/v1/workspace/${encodeURIComponent(brief.id)}/clarifications`, {
        method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ version: brief.version, answers: answers.map(({ question, answer }) => ({ question, answer })) }),
    });
    const result = await response.json().catch(() => null);
    if (!response.ok) throw new Error(typeof result?.detail === "string" ? result.detail : "Could not save the answers. Try again.");
    return result;
}

export async function requestGeneratedBrief(projectRequest, signal, mode = "direct") {
    let response;
    try {
        response = await fetch(`${API_BASE_URL}/api/v1/briefs/generate`, {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ project_request: projectRequest, mode }),
            signal,
        });
    } catch (error) {
        if (error instanceof TypeError) {
            throw new Error("Could not connect to BriefReady. Check that the API is running, then try again.", { cause: error });
        }
        throw error;
    }

    const brief = await response.json().catch(() => ({}));
    if (!response.ok || !brief?.id) {
        throw Object.assign(new Error(typeof brief?.detail === "string" ? brief.detail : "The brief could not be generated. Try again."), {
            status: response.status,
        });
    }
    return brief;
}
