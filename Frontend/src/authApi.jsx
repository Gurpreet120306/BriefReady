const API_URL = import.meta.env.VITE_API_URL || "";
export const DEFAULT_SIGNUP_ROLE = "client";

export function googleAuthUrl(flow, role) {
    const params = new URLSearchParams({ flow });

    if (role) {
        params.set("role", role);
    }

    return `${API_URL}/api/v1/auth/google/start?${params.toString()}`;
}

export function facebookAuthUrl(flow, role) {
    const params = new URLSearchParams({ flow });
    if (role) params.set("role", role);
    return `${API_URL}/api/v1/auth/facebook/start?${params.toString()}`;
}

function providerAuthUrl(provider, flow, role) {
    const params = new URLSearchParams({ flow });
    if (role) params.set("role", role);
    return `${API_URL}/api/v1/auth/${provider}/start?${params.toString()}`;
}

export function githubAuthUrl(flow, role) {
    return providerAuthUrl("github", flow, role);
}

export function xAuthUrl(flow, role) {
    return providerAuthUrl("x", flow, role);
}

export async function authRequest(path, body) {
    const response = await fetch(`${API_URL}/api/v1/auth${path}`, {
        credentials: "include",
        ...(body !== undefined && {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
        }),
    });

    const data = await response.json().catch(() => null);

    if (!response.ok) {
        if (response.status === 403 && data?.detail === "Request origin is not allowed.") {
            const message = import.meta.env.DEV
                ? `The backend does not allow ${window.location.origin}. Use an approved frontend URL or allow this exact origin in your backend settings.`
                : "This frontend URL is not approved for sign-in. Open BriefReady from an approved URL.";
            throw new Error(message);
        }

        const message = typeof data?.detail === "string"
            ? data.detail
            : "Check your details and try again.";

        throw new Error(message);
    }

    return data;
}
