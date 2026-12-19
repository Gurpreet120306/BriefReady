import { questionKey } from "./briefClarifications.js";

export function briefReadiness(brief) {
    const confirmedCount = brief.confirmed_requirements?.length ?? 0;
    const missingCount = brief.missing_decisions?.length ?? 0;
    const unclearCount = brief.unclear_wording?.length ?? 0;
    const total = confirmedCount + missingCount + unclearCount;
    // Reserve 100% for briefs with no recorded gaps.
    const score = total ? Math.floor(confirmedCount * 100 / total) : 0;
    return { confirmedCount, missingCount, unclearCount, score };
}

function distinctCount(values) {
    return new Set(values.filter((value) => typeof value === "string" && value.trim())
        .map(questionKey)).size;
}

export function readinessBenchmark(brief, answers = [], originalRequest = brief.original_request) {
    const requirements = distinctCount((brief.confirmed_requirements ?? []).map(({ requirement }) => requirement));
    const deliverables = distinctCount((brief.deliverables ?? [])
        .filter(({ status }) => status === "confirmed").map(({ title }) => title));
    const gaps = (brief.missing_decisions?.length ?? 0) + (brief.unclear_wording?.length ?? 0);
    const answered = new Set(answers.filter(({ answer, resolved }) => answer?.trim() && resolved !== false)
        .map(({ question }) => questionKey(question)));
    // Include resolved answers even after their question is removed from the open queue.
    const resolvedQuestions = [...answered].filter((key) => key
        && key !== "requested brief changes" && key !== "current project brief").length;
    const hasScope = requirements > 0 || deliverables > 0;
    const components = [
        { label: "Original request", points: originalRequest?.trim() ? 10 : 0 },
        { label: "Drafted brief", points: brief.professional_draft?.trim() ? 10 : 0 },
        { label: "Confirmed requirements", points: requirements * 5 },
        { label: "Confirmed deliverables", points: deliverables * 5 },
        { label: "Scope clarity", points: hasScope ? Math.max(0, 20 - gaps * 5) : 0 },
        { label: "Client questions answered", points: resolvedQuestions * 5 },
    ];
    return { score: components.reduce((sum, { points }) => sum + points, 0), components };
}
