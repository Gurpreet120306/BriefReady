import { getIdeas } from "./workspace";

export const MIN_READY_SUGGESTIONS = 3;
export const MAX_GENERATED_SUGGESTIONS = 12;

export async function generateFreshSuggestions(id, brief, previous, count, isCurrent) {
    if (!isCurrent()) return [];
    return (await getIdeas(id, brief, previous, count)).titles;
}
