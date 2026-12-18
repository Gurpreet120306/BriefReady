import { API_BASE_URL } from "./briefApi";

const profileFields = new Set([
    "displayName", "username", "dateOfBirth", "organization", "bio", "photo", "contactEmail", "phone", "whatsapp", "title", "timezone", "workStart", "workEnd", "workHours",
]);

function profileFieldErrors(value) {
    const detail = value?.detail;
    const entries = Array.isArray(detail)
        ? detail.map(({ loc, msg }) => [loc?.at(-1), msg])
        : Object.entries(value?.fields ?? {});
    const fields = Object.fromEntries(entries.filter(([field, message]) =>
        profileFields.has(field) && typeof message === "string"));
    if (typeof detail === "string" && /^That username is already in use\.?$/i.test(detail)) {
        fields.username = detail;
    }
    return fields;
}

export async function accountRequest(id, resource, body) {
    const response = await fetch(API_BASE_URL + "/api/v1/account/" + encodeURIComponent(id) + "/" + resource, {
        credentials: "include",
        cache: "no-store",
        ...(body === undefined ? {} : {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
        }),
    });
    const value = await response.json().catch(() => null);
    if (!response.ok || !value) {
        const message = typeof value?.detail === "string" ? value.detail
            : "Could not sync account data. Check your connection.";
        throw Object.assign(new Error(message), {
            status: response.status,
            fields: resource === "profile" ? profileFieldErrors(value) : {},
        });
    }
    return value;
}
