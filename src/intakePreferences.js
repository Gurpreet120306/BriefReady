export const INTAKE_QUESTION_LIMIT = 7;

export const technicalExperience = {
    nontechnical: {
        label: "Non-technical",
        description: "Ask about goals, users, and workflows.",
        guidance: "Use plain language. Ask about goals, users, workflows, scope, deadlines, budget, and existing services the client needs to keep. Do not ask the client to choose a framework, database, backend design, hosting architecture, authentication protocol, or deployment setup. Recommend the simplest suitable implementation defaults for unspecified technical choices, respect constraints already provided, and label those defaults as recommendations instead of confirmed requirements.",
    },
    familiar: {
        label: "Some technical knowledge",
        description: "Include practical details about tools and integrations.",
        guidance: "Ask about existing tools, required integrations, and technical constraints with practical consequences. Explain unfamiliar terms briefly. Recommend defaults for architecture and implementation choices the client has not specified.",
    },
    technical: {
        label: "Technical",
        description: "Include architecture and implementation questions when relevant.",
        guidance: "Ask about architecture, integrations, security, deployment, or data ownership when the answer affects scope. Skip technical preferences that can safely be recommended as defaults.",
    },
};

const implementationTopic = /\b(?:back[ -]?end|front[ -]?end|tech(?:nology)? stack|framework|database|orm|data (?:model|schema)|api (?:design|architecture|protocol|endpoints?)|webhooks?|microservices?|serverless|containers?|kubernetes|docker|deployment|ci\s*\/\s*cd|cloud provider|hosting (?:provider|architecture|environment)|authentication (?:protocol|stack|architecture)|oauth|saml|cach(?:e|ing))\b/i;
const stackChoice = /\b(?:React|Vue|Angular|Next\.js|Node\.js|Django|Laravel|Postgres(?:QL)?|MySQL|MongoDB|Redis|REST|GraphQL|AWS|Azure|GCP)\b/i;

export function questionsForIntake(items, level) {
    const questions = Array.isArray(items) ? items.filter((item) => typeof item?.question === "string" && item.question.trim()) : [];
    if (level !== "nontechnical") return questions;

    return questions.filter(({ question, related_topic }) => {
        const wording = `${question} ${related_topic ?? ""}`;
        return !implementationTopic.test(wording) && !stackChoice.test(wording);
    });
}
