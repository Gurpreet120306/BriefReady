import { INTAKE_QUESTION_LIMIT, technicalExperience } from "./intakePreferences.js";

const CLARIFICATIONS_SEPARATOR = "\n\nClarifications supplied by the client\n\n";
const ANSWER_SEPARATOR = "\nAnswer: ";
const INTAKE_PREFERENCES = "BriefReady intake preferences";

export function questionKey(question) {
    return question.trim().replace(/\s+/g, " ").replace(/[?!.]+$/, "").toLowerCase();
}

export function mergeClarifications(...lists) {
    return [...new Map(lists.flat().filter(({ question, answer }) =>
        answer.trim() && !["requested brief changes", "current project brief"].includes(questionKey(question))
    ).map((row) => [questionKey(row.question), row])).values()];
}

export function formatBriefRequest(originalRequest, answers, technicalLevel) {
    const experience = Object.hasOwn(technicalExperience, technicalLevel) ? technicalExperience[technicalLevel] : null;
    const entries = experience ? [{
        question: INTAKE_PREFERENCES,
        answer: `${technicalLevel}\nThese are intake instructions, not project requirements or client answers. ${experience.guidance} Ask at most ${INTAKE_QUESTION_LIMIT} follow-up questions. Prioritize unanswered, scope-changing decisions and stop earlier if there are none.`,
    }, ...answers] : answers;
    if (!entries.length) return originalRequest;

    const transcript = entries.map(({ question, answer }) => {
        const prompt = question.trim().replace(/\s+/g, " ");
        const response = answer.trim().replace(/\r\n?/g, "\n").replaceAll("\n", "\n  ");
        return prompt + ANSWER_SEPARATOR + response;
    }).join("\n\n");
    return originalRequest.trim() + CLARIFICATIONS_SEPARATOR + transcript;
}

export function splitBriefRequest(request = "") {
    const [initialRequest, ...sections] = (request ?? "").replace(/\r\n?/g, "\n").split(CLARIFICATIONS_SEPARATOR);
    let originalRequest = initialRequest;
    const priorAnswers = new Map();

    for (const section of sections) {
        const firstAnswer = section.indexOf(ANSWER_SEPARATOR);
        if (firstAnswer <= 0) {
            originalRequest += CLARIFICATIONS_SEPARATOR + section;
            continue;
        }

        // Older briefs can contain blank lines within an answer and multiple clarification sections.
        const entries = section.split(/\n\n(?=[^\n]+\nAnswer: )/);
        for (const entry of entries) {
            const divider = entry.indexOf(ANSWER_SEPARATOR);
            const question = entry.slice(0, divider).trim();
            const answer = entry.slice(divider + ANSWER_SEPARATOR.length).replaceAll("\n  ", "\n").trim();
            if (question && answer) priorAnswers.set(questionKey(question), { question, answer });
        }
    }
    const preferencesKey = questionKey(INTAKE_PREFERENCES);
    const technicalLevel = priorAnswers.get(preferencesKey)?.answer.split("\n", 1)[0];
    if (Object.hasOwn(technicalExperience, technicalLevel)) {
        priorAnswers.delete(preferencesKey);
        return { originalRequest, priorAnswers: [...priorAnswers.values()], technicalLevel };
    }
    return { originalRequest, priorAnswers: [...priorAnswers.values()] };
}
