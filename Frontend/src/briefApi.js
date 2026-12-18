export const API_BASE_URL = import.meta.env.VITE_API_URL || "";
export const MAX_REQUEST_LENGTH = 20000;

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
