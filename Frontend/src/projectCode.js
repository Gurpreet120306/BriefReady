const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

const alphabetSize = 36n ** 9n;
const shortCodePattern = /^(?:[a-z0-9]{9}|[a-z0-9]{3}(?:-[a-z0-9]{3}){2})$/i;

export function makeProjectCode(id) {
    const canonicalId = uuid.test(id) ? id.toLowerCase() : id;
    // FNV-1a keeps the code stable across devices without storing a second identifier.
    let hash = 0xcbf29ce484222325n;
    for (const byte of new TextEncoder().encode(canonicalId)) {
        hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x100000001b3n);
    }
    const value = (hash % alphabetSize).toString(36).padStart(9, "0");
    return `${value.slice(0, 3)}-${value.slice(3, 6)}-${value.slice(6)}`;
}

export function resolveProjectCode(input, projects) {
    const code = input.trim();
    if (!shortCodePattern.test(code)) {
        const id = projectFromLegacyCode(code);
        return id ? { id } : { error: "Enter a code like ah4-39i-wud." };
    }

    const key = code.toLowerCase().replaceAll("-", "");
    const matches = projects.filter(({ id }) => makeProjectCode(String(id)).replaceAll("-", "") === key);
    if (matches.length > 1) return { error: "More than one project matches this code. Choose by title instead." };
    if (!matches.length) return { error: "No project you can access matches that code." };
    return { id: String(matches[0].id) };
}

export function projectFromLegacyCode(code) {
    const match = /^BR-([UP])([\w-]{1,500})$/.exec(code.trim());
    if (!match) return null;
    try {
        const bytes = Uint8Array.from(atob(match[2].replaceAll("-", "+").replaceAll("_", "/")), (char) => char.charCodeAt(0));
        if (match[1] === "P") {
            const id = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
            return id && (!id.includes("/") && !bytes.some((byte) => byte < 32)) && id !== "." && id !== ".." ? id : null;
        }
        if (bytes.length !== 16) return null;
        const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
        return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
    } catch {
        return null;
    }
}
