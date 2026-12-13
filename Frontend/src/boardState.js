export const BOARD_STAGES = [
    ["todo", "To do"],
    ["progress", "In progress"],
    ["review", "In review"],
    ["done", "Done"],
];

export function itemKeys(deliverables) {
    const occurrences = new Map();
    return deliverables.map(({ title }) => {
        const occurrence = occurrences.get(title) || 0;
        occurrences.set(title, occurrence + 1);
        return JSON.stringify([title, occurrence]);
    });
}

export function stageFor(item, card) {
    if (item.completed) return "done";
    return card?.stage === "progress" || card?.stage === "review" ? card.stage : "todo";
}

export function boardColumns(items, keys, cards, optimized) {
    const columns = Object.fromEntries(BOARD_STAGES.map(([stage, label]) => [stage, { stage, label, entries: [] }]));
    items.forEach((item, index) => {
        const key = keys[index];
        const card = cards[key];
        const tasks = Array.isArray(card?.subtasks) ? card.subtasks : [];
        const progress = tasks.length ? tasks.filter((task) => task.completed).length / tasks.length : 0;
        columns[stageFor(item, card)].entries.push({ item, index, key, tasks, progress, collapsed: card?.collapsed !== false });
    });

    if (optimized) {
        for (const [stage, { entries }] of Object.entries(columns)) {
            if (stage === "done") continue;
            entries.sort((a, b) => (
                Number(b.item.status === "confirmed") - Number(a.item.status === "confirmed")
                || b.progress - a.progress
                || a.index - b.index
            ));
        }
    }
    return Object.values(columns);
}

export function readBoard(key) {
    try {
        const board = JSON.parse(localStorage.getItem(key) || "{}");
        return {
            cards: board.cards && typeof board.cards === "object" ? board.cards : {},
            dismissed: Array.isArray(board.dismissed) ? board.dismissed : [],
            optimized: board.optimized === true,
        };
    } catch {
        return { cards: {}, dismissed: [], optimized: false };
    }
}

export function remapCards(cards, previous, next, removedIndex = -1) {
    const previousKeys = itemKeys(previous);
    const nextKeys = itemKeys(next);
    return Object.fromEntries(nextKeys.flatMap((key, index) => {
        const previousIndex = removedIndex !== -1 && index >= removedIndex ? index + 1 : index;
        const card = cards[previousKeys[previousIndex]];
        return card ? [[key, card]] : [];
    }));
}

export function recommendationsFor(brief) {
    const source = Array.isArray(brief.recommended_ideas) ? brief.recommended_ideas : [];
    const ideas = source.flatMap((idea) => {
        const title = typeof idea === "string" ? idea : idea?.title || idea?.idea || idea?.recommendation || idea?.suggestion;
        const reason = idea?.reason || idea?.rationale || idea?.description || idea?.why_it_helps;
        return typeof title === "string" && title.trim()
            ? [{ title: title.trim(), reason: typeof reason === "string" ? reason : "" }]
            : [];
    });
    return ideas.length ? ideas : decisionSuggestionsFor({ missing_decisions: brief.missing_decisions });
}

export function decisionSuggestionsFor(brief) {
    return [
        ...(brief.missing_decisions || []).map(({ topic, description }) => ({ label: topic, reason: description })),
        ...(brief.unclear_wording || []).map(({ quote, reason }) => ({ label: quote, reason })),
    ].filter(({ label }) => typeof label === "string" && label.trim())
        .map(({ label, reason }) => ({ title: `Clarify ${label.trim()}`, reason }));
}

export function normalizedTitle(title) {
    return title.trim().replace(/\s+/g, " ").toLowerCase();
}
