function items(values) {
    return values.length ? values.map((value) => "- " + value).join("\n") : "- None recorded.";
}

function openDecisions(brief) {
    return [
        ...(brief.unclear_wording || []).map(({ quote, reason }) => `“${quote}” — ${reason}`),
        ...(brief.missing_decisions || []).map(({ topic, description }) => `${topic}: ${description}`),
    ];
}

export function clarificationText(answers) {
    return answers.map(({ question, answer }) => `${question} — ${answer}`);
}

export function generateProjectDocument(type, brief, originalRequest, answers, summary) {
    const deliverables = brief.deliverables || [];
    const confirmed = [...new Set([
        ...(brief.confirmed_requirements || []).map(({ requirement }) => requirement),
        ...deliverables.filter(({ status }) => status === "confirmed").map(({ title }) => title),
    ].filter(Boolean))];
    const suggested = deliverables.filter(({ status }) => status !== "confirmed").map(({ title }) => title);
    const proposals = [...new Set([...suggested, ...(brief.recommended_ideas || []).map(({ title }) => title)])];
    const decisions = openDecisions(brief);
    const proposedTerms = "Any unconfirmed project payment terms and meeting schedules are proposed and require agreement.";

    const sections = type === "srs" ? [
        ["Purpose and scope", originalRequest || "No original request was saved."],
        ["Confirmed requirements", confirmed.map((requirement, index) => `REQ-${String(index + 1).padStart(2, "0")}: ${requirement}`)],
        ["Proposed scope", proposals],
        ["Proposed terms and meetings", proposedTerms],
        ["Answered clarifications", clarificationText(answers)],
        ["Open decisions", decisions],
    ] : [
        ["Client request", originalRequest || "No original request was saved."],
        ["Project summary", summary || originalRequest || "No project summary was saved."],
        ["Confirmed scope", confirmed],
        ["Proposed scope", proposals],
        ["Proposed terms and meetings", proposedTerms],
        ["Answered clarifications", clarificationText(answers)],
        ["Open decisions", decisions],
    ];
    if (brief.agreed_changes?.length) {
        sections.push(["Agreed changes", brief.agreed_changes.map(({ category, text }) => `${category}: ${text}`)]);
    }
    const label = type === "srs" ? "Software Requirements Specification" : "Project brief";
    const slug = (brief.title || "project").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "project";
    const title = brief.title || "Project";
    if (brief.version) sections.unshift(["Brief revision", String(brief.version)]);
    const content = [`# ${title}`, label, ...sections.map(([heading, body]) => (
        `## ${heading}\n\n${Array.isArray(body) ? items(body) : body}`
    ))].join("\n\n");
    return { type, title, label, sections, content, filename: `${slug}-${type}` };
}

