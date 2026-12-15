import { API_BASE_URL, MAX_REQUEST_LENGTH, requestGeneratedBrief } from "./briefApi";

export const MIN_READY_SUGGESTIONS = 3;
export const MAX_GENERATED_SUGGESTIONS = 12;
const MAX_ATTEMPTS = 3;

function suggestionKey(title) {
    return title.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

async function generateIdeas(projectId, prompt) {
    const draft = await requestGeneratedBrief(prompt);
    if (draft.id === projectId || draft.original_request !== prompt) {
        throw new Error("The suggestion service returned an unexpected project. Try again.");
    }

    // The generation endpoint saves a draft. Remove only the draft this request created.
    const cleanup = await fetch(`${API_BASE_URL}/api/v1/briefs/${encodeURIComponent(draft.id)}`, {
        method: "DELETE",
        credentials: "include",
    });
    if (!cleanup.ok && cleanup.status !== 404) {
        throw new Error("Could not clean up the temporary suggestions draft. Check My Projects before retrying.");
    }

    return draft.recommended_ideas || [];
}

export async function generateFreshSuggestions(projectId, brief, previousTitles, count, isCurrent) {
    const excluded = new Set(previousTitles.map(suggestionKey));
    const fresh = [];
    for (let attempt = 0; attempt < MAX_ATTEMPTS && isCurrent(); attempt++) {
        const instructions = [
            `Review the updated project brief below. In recommended_ideas, suggest ${count - fresh.length} distinct, concrete improvements that fit this project's scope.`,
            "Avoid implementing decisions without confirmation. Do not repeat, rename, or paraphrase any existing scope or previous idea.",
            "Previous ideas and existing scope to exclude:",
            JSON.stringify([...previousTitles, ...fresh]),
            "Updated project brief:",
            brief,
        ].join("\n\n").trim();
        if (instructions.length > MAX_REQUEST_LENGTH) {
            throw new Error("The brief and suggestion history are too long for AI review.");
        }
        const ideas = await generateIdeas(projectId, instructions);
        for (const item of ideas) {
            const title = typeof item?.title === "string" ? item.title.trim() : "";
            const key = suggestionKey(title);
            if (!key || excluded.has(key) || fresh.length >= count) continue;
            excluded.add(key);
            fresh.push(title);
        }
        if (fresh.length >= count) return fresh;
    }
    throw new Error("AI did not return enough distinct suggestions. Try again.");
}
