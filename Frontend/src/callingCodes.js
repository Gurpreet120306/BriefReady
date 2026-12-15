export const callingCodes = [
    ["+91", "India", "🇮🇳"],
    ["+1", "US / Canada", "🇺🇸 🇨🇦"],
    ["+44", "UK", "🇬🇧"],
    ["+61", "Australia", "🇦🇺"],
    ["+971", "UAE", "🇦🇪"],
    ["+65", "Singapore", "🇸🇬"],
    ["+49", "Germany", "🇩🇪"],
    ["+33", "France", "🇫🇷"],
];

export function splitCallingCode(value, defaultCode = "+91") {
    const normalized = String(value || "").replace(/[\s().-]/g, "");
    const code = callingCodes.find(([prefix]) => normalized.startsWith(prefix))?.[0];
    return {
        code: code ?? (normalized.startsWith("+") ? "" : defaultCode),
        number: code ? normalized.slice(code.length) : normalized,
    };
}

