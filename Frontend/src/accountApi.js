import { API_BASE_URL } from "./briefApi";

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
        if (response.status === 422 && resource === "profile") {
            throw new Error("Check the birth date, field lengths and image format.");
        }
        throw new Error(typeof value?.detail === "string" ? value.detail : "Could not sync account data. Check your connection.");
    }
    return value;
}
