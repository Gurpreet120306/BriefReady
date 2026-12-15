const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

export function makeProjectCode(id) {
    const compact = uuid.test(id);
    const bytes = compact
        ? String.fromCharCode(...id.replaceAll("-", "").match(/../g).map((pair) => parseInt(pair, 16)))
        : String.fromCharCode(...new TextEncoder().encode(id));
    return (compact ? "BR-U" : "BR-P") + btoa(bytes).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export function projectFromCode(code) {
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
