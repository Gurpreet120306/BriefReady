export const API_BASE_URL = import.meta.env.VITE_API_URL ||
    (import.meta.env.DEV ? "http://localhost:8000" : "");
export const MAX_REQUEST_LENGTH = 20000;

export async function requestGeneratedBrief(projectRequest, signal) {
    let response;
    try {
        response = await fetch(`${API_BASE_URL}/api/v1/briefs/generate`, {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ project_request: projectRequest }),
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
        throw new Error(typeof brief?.detail === "string" ? brief.detail : "The brief could not be generated. Try again.");
    }
    return brief;
}
