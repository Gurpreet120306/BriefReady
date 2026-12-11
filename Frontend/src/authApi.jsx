const API_URL = import.meta.env.VITE_API_URL || (import.meta.env.DEV ? "http://localhost:8000" : "");

export function googleAuthUrl(flow, role) {
    const params = new URLSearchParams({ flow });

    if (role) {
        params.set("role", role);
    }

    return `${API_URL}/api/v1/auth/google/start?${params.toString()}`;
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
        const message = typeof data?.detail === "string"
            ? data.detail
            : "Check your details and try again.";

        throw new Error(message);
    }

    return data;
}