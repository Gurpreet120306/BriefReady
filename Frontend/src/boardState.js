export const BOARD_STAGES = [
    ["todo", "To do"],
    ["progress", "In progress"],
    ["review", "In review"],
    ["done", "Done"],
];

export const workflowStageIcons = {
    todo: "circle", progress: "arrow-repeat", review: "check2-square", done: "check-circle-fill",
};

export function nextDeveloperStage(stage) {
    return { todo: "progress", progress: "review" }[stage];
}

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

const priorityOrder = ["urgent", "high", "medium", "low"];

export function compareDeliverablePriority(first, second) {
    const rank = (item) => {
        const index = priorityOrder.indexOf(item.priority);
        return index < 0 ? priorityOrder.length : index;
    };
    return rank(first) - rank(second);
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

    for (const [stage, { entries }] of Object.entries(columns)) {
        entries.sort((a, b) => compareDeliverablePriority(a.item, b.item)
            || (optimized && stage !== "done" ? (
                Number(b.item.status === "confirmed") - Number(a.item.status === "confirmed")
                || b.progress - a.progress
            ) : 0)
            || a.index - b.index);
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
    if (ideas.length) return ideas;

    return (brief.missing_decisions || []).map(({ topic, description }) => ({
        title: `Clarify ${topic}`,
        reason: description,
    }));
}

export function normalizedTitle(title) {
    return title.trim().replace(/\s+/g, " ").toLowerCase();
}
