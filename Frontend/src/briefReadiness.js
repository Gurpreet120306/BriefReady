export function briefReadiness(brief) {
    const confirmedCount = brief.confirmed_requirements?.length ?? 0;
    const missingCount = brief.missing_decisions?.length ?? 0;
    const unclearCount = brief.unclear_wording?.length ?? 0;
    const total = confirmedCount + missingCount + unclearCount;
    // Reserve 100% for briefs with no recorded gaps.
    const score = total ? Math.floor(confirmedCount * 100 / total) : 0;
    return { confirmedCount, missingCount, unclearCount, score };
}
