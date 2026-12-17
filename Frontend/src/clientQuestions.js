import { questionKey } from "./briefClarifications.js";

const priorityTopics = [
    /\b(deadline|launch|milestones?|target date|delivery date|schedule|timeline|due|go.live|when)\b/i,
    /\b(scope|must.have|in scope|out of scope|deliverables?|requirements?|features?|budget|which pages)\b/i,
    /\b(acceptance|sign.off|approve|success|criteria|measure|test|done)\b/i,
    /\b(responsib|who|owner|provide|content|assets|access|maintain|manage)\w*\b/i,
];

export function prioritizeClientQuestions(items, answered = []) {
    const seen = new Set(answered.filter(({ answer }) => answer?.trim()).map(({ question }) => questionKey(question)));
    return (items ?? []).flatMap((item) => {
        const question = item.question?.trim();
        if (!question || seen.has(questionKey(question))) return [];
        seen.add(questionKey(question));
        const priority = priorityTopics.findIndex((pattern) => pattern.test(`${item.related_topic ?? ""} ${question}`));
        return [{ ...item, question, priority: priority === -1 ? priorityTopics.length : priority }];
    }).sort((first, second) => first.priority - second.priority);
}

export function formatClientQuestions(items) {
    return items.map(({ question }, index) => `${index + 1}. ${question}`).join("\n");
}
