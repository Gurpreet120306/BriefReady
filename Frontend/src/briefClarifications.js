const CLARIFICATIONS_SEPARATOR = "\n\nClarifications supplied by the client\n\n";
const ANSWER_SEPARATOR = "\nAnswer: ";

export function questionKey(question) {
    return question.trim().replace(/\s+/g, " ").replace(/[?!.]+$/, "").toLowerCase();
}

export function formatBriefRequest(originalRequest, answers) {
    if (!answers.length) return originalRequest;

    const transcript = answers.map(({ question, answer }) => {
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
    return { originalRequest, priorAnswers: [...priorAnswers.values()] };
}
