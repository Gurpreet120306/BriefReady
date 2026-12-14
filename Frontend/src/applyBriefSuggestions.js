import { normalizedTitle } from "./boardState.js";

const commonWords = new Set([
    "add", "allow", "and", "enable", "for", "from", "include", "including", "integration",
    "platform", "project", "provide", "should", "support", "system", "that", "the", "use",
    "user", "users", "with",
]);
const sentences = typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter("en", { granularity: "sentence" })
    : null;

function asSentence(text) {
    const wording = text.trim();
    if (!wording) return "";
    return /[.!?]$/.test(wording) ? wording : wording + ".";
}

function additionSentence(title) {
    const wording = asSentence(title).replace(/^use of\s+/i, "Use ");
    if (!wording) return "";
    const label = /^[A-Z][a-z]/.test(wording) ? wording[0].toLowerCase() + wording.slice(1) : wording;
    if (/^(?:add|allow|enable|include|provide|support|use|implement)\s/i.test(label)) return "The project should " + label;
    return "The project should include " + label;
}

export function inlineSavedAdditions(text) {
    return text.replace(/(^|\r?\n(?:[ \t]*\r?\n)*)Proposed addition \(pending client confirmation\):[ \t]*([^\r\n]+)/g,
        (_, separator, title) => (separator ? "\n" : "") + additionSentence(title));
}

function topicWords(text) {
    const words = text.toLowerCase().match(/\p{L}{3,}/gu) || [];
    return new Set(words
        .filter(word => !commonWords.has(word))
        .map(word => word.length > 4 ? word.replace(/(?:ing|ed|s)$/, "") : word));
}

export function removeBriefSuggestion(draft, target, tracked) {
    if (!target) return draft;
    const wanted = normalizedTitle(target).replace(/[.!?]+$/, "");
    for (const row of draft.matchAll(/[^\r\n]+/g)) {
        const segments = sentences?.segment(row[0]) ?? [{ segment: row[0], index: 0 }];
        for (const { segment, index } of segments) {
            const text = segment.trim().replace(/^(?:[-*•]|\d+[.)])\s+/, "");
            if (normalizedTitle(text).replace(/[.!?]+$/, "") !== wanted) continue;
            const start = row.index + index;
            const end = start + segment.length;
            const wholeLine = index === 0 && segment.length === row[0].length;
            const after = draft.slice(end);
            const next = wholeLine ? after.replace(/^\r?\n/, "") : after;
            return (draft.slice(0, start) + next).trim();
        }
    }

    // Older highlighted additions may be embedded in a paragraph.
    const at = tracked ? draft.indexOf(target) : -1;
    if (at >= 0) {
        const before = draft.slice(0, at).trimEnd();
        const after = draft.slice(at + target.length);
        return (before + (before && /^[ \t]/.test(after) ? " " : "") + after.replace(/^[ \t]+/, "")).trim();
    }
    return draft;
}

function insertSuggestion(draft, title, line) {
    const terms = topicWords(title);
    let position = draft.trimEnd().length;
    let bestScore = 0;

    // Look within each line so existing paragraph and list boundaries stay intact.
    for (const row of draft.matchAll(/[^\r\n]+/g)) {
        const segments = sentences?.segment(row[0]) ?? [{ segment: row[0], index: 0 }];
        for (const { segment, index } of segments) {
            const text = segment.trimEnd();
            if (!text || text.endsWith(":") || /^\s*#/.test(text)) continue;
            const words = topicWords(text);
            const score = [...terms].filter(term => words.has(term)).length;
            if (score > 0 && score >= bestScore) {
                bestScore = score;
                position = row.index + index + text.length;
            }
        }
    }

    const before = draft.slice(0, position).trimEnd();
    const after = draft.slice(position).replace(/^[ \t]+/, "");
    const newline = draft.includes("\r\n") ? "\r\n" : "\n";
    const suffix = !after.trim() ? "" : /^\r?\n/.test(after) ? after : newline + after;
    return (before ? before + newline : "") + line + suffix;
}

export function applyBriefAdditions(draft, additions, previousHighlights, previousTargets) {
    const highlights = new Set(previousHighlights);
    const addedSuggestionTargets = { ...previousTargets };
    let summary = draft;

    for (const { title } of additions) {
        const line = additionSentence(title);
        if (!line) continue;
        if (!summary.includes(line)) summary = insertSuggestion(summary, title, line);
        highlights.add(line);
        addedSuggestionTargets[normalizedTitle(title)] = line;
    }

    return {
        summary,
        suggestionSentences: [...highlights].filter(text => summary.includes(text)),
        addedSuggestionTargets,
    };
}
