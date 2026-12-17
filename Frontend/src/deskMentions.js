export function mentionHandle(member) {
    const candidates = [member.username, member.email, member.name?.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")];
    return candidates.find((value) => typeof value === "string" && /^[\w](?:[\w.+@-]*\w)?$/.test(value)) || "";
}

export function splitMentions(text) {
    return text.split(/((?<![\w@])@\w(?:[\w.+@-]*\w)?)/g);
}

export function mentionsMember(text, member) {
    const handles = [mentionHandle(member), member.email, member.username].filter(Boolean).map((handle) => handle.toLowerCase());
    return splitMentions(text).some((part, index) => index % 2 === 1 && handles.includes(part.slice(1).toLowerCase()));
}
