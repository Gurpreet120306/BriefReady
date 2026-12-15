import { useEffect } from "react";
import { useAuth } from "./authContext";
import { deskRequest, presenceHeartbeat, readDeskWorkspace, tabPresenceKey } from "./deskApi";

export default function DeskPresence() {
    const { user } = useAuth();
    useEffect(() => {
        if (!user) return;
        const controller = new AbortController();
        let busy = false;
        async function heartbeat() {
            if (busy || controller.signal.aborted) return;
            busy = true;
            try {
                const current = () => JSON.parse(sessionStorage.getItem(tabPresenceKey(user)) || "[]");
                await Promise.allSettled(current().map(async (id) => {
                    const path = `workspace/${encodeURIComponent(id)}`;
                    const { version } = readDeskWorkspace(await deskRequest(path, { signal: controller.signal }));
                    if (!current().includes(id) || !Number.isInteger(Number(version)) || Number(version) < 1) return;
                    await deskRequest(`${path}/actions`, { signal: controller.signal, method: "POST",
                        body: { action: "comment", version: Number(version), text: presenceHeartbeat },
                    });
                }));
            } finally {
                busy = false;
            }
        }
        const timer = setInterval(() => heartbeat().catch(() => {}), 45000);
        const reconnect = () => heartbeat().catch(() => {});
        window.addEventListener("online", reconnect);
        window.addEventListener("focus", reconnect);
        return () => {
            controller.abort();
            clearInterval(timer);
            window.removeEventListener("online", reconnect);
            window.removeEventListener("focus", reconnect);
        };
    }, [user]);
    return null;
}
