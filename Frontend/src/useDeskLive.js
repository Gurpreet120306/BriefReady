import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { deskRequest, readDeskWorkspace } from "./deskApi";

const emptySnapshot = { workspace: null, error: "", checkedAt: 0 };

export function useDeskLive(projectId, accountId, interval = 2000) {
    const key = projectId && accountId ? JSON.stringify([accountId, projectId]) : "";
    const [result, setResult] = useState(null);
    const loader = useRef(null);
    const refresh = useCallback(() => loader.current?.(), []);

    useEffect(() => {
        if (!key) return;

        const path = `workspace/${encodeURIComponent(projectId)}`;
        let request;
        let timer;

        async function load() {
            window.clearTimeout(timer);
            request?.abort();
            const controller = new AbortController();
            request = controller;
            let delay = document.hidden ? Math.max(12000, interval) : interval;

            try {
                const payload = await deskRequest(path, { signal: controller.signal });
                if (!controller.signal.aborted) {
                    const workspace = readDeskWorkspace(payload); setResult({ key, workspace, error: "", checkedAt: Date.now() }); return workspace;
                }
            } catch (error) {
                if (!controller.signal.aborted) {
                    const inaccessible = [401, 403, 404].includes(error.status);
                    const message = error.status ? error.message : "Unable to refresh project updates. Retrying…";
                    delay = Math.max(delay, inaccessible ? 15000 : 4500);
                    setResult((previous) => ({
                        key, error: message, checkedAt: Date.now(),
                        workspace: !inaccessible && previous?.key === key ? previous.workspace : null,
                    }));
                }
            } finally {
                if (!controller.signal.aborted) timer = window.setTimeout(load, delay);
            }
        }

        function refreshWhenVisible() {
            if (!document.hidden) load();
        }

        loader.current = load;
        load();
        window.addEventListener("focus", refreshWhenVisible);
        window.addEventListener("online", refreshWhenVisible);
        document.addEventListener("visibilitychange", refreshWhenVisible);

        return () => {
            loader.current = null;
            request?.abort();
            window.clearTimeout(timer);
            window.removeEventListener("focus", refreshWhenVisible);
            window.removeEventListener("online", refreshWhenVisible);
            document.removeEventListener("visibilitychange", refreshWhenVisible);
        };
    }, [key, projectId, interval]);

    const snapshot = key && result?.key === key ? result : emptySnapshot;
    return useMemo(() => ({ ...snapshot, projectId, refresh }), [snapshot, projectId, refresh]);
}
