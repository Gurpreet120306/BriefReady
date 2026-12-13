import { useCallback, useEffect, useMemo, useState } from "react";
import { Outlet } from "react-router-dom";
import { useAuth } from "../authContext";
import { accountRequest } from "../accountApi";
import { getBriefHistoryKey, readBriefHistory, useBriefId } from "../briefHistory";
import Sidebar from "./Sidebar";
import "./Layout.css";

const queues = new Map();

async function sync(id, body) {
    const send = payload => accountRequest(id, "recent", payload);
    const state = await send();
    if (!state.initialized) {
        const key = getBriefHistoryKey({ id });
        const old = readBriefHistory(key);
        const initialized = await send({
            action: "initialize",
            previous: old.filter(x => !x.removed).slice(0,100).map(x => x.id),
            hidden: old.filter(x => x.removed).slice(0,1000).map(x => x.id),
        });
        try { localStorage.removeItem(key); } catch { /* Already imported. */ }
        if (!body) return initialized.items;
    }
    return body ? (await send(body)).items : state.items;
}

export default function Layout() {
    const [leftCollapsed, setLeftCollapsed] = useState(false);
    const [recent, setRecent] = useState({});
    const { user } = useAuth();
    const id = user?.id;
    const activeBriefId = useBriefId();
    const history = id ? (recent.id === id ? recent.items : null) : user === null ? [] : null;

    const refresh = useCallback((body) => {
        if (!id) return;
        const before = queues.get(id) || Promise.resolve();
        const next = before.then(() => sync(id, body))
            .then(items => setRecent({ id, items }))
            .catch(error => setRecent(old => ({
                id, items: old.id === id ? old.items : [], error: error.message, retry: body,
            })))
            .finally(() => { if (queues.get(id) === next) queues.delete(id); });
        queues.set(id, next);
    }, [id]);

    useEffect(() => {
        function reload() { refresh(); }
        reload();
        window.addEventListener("focus", reload);
        return () => window.removeEventListener("focus", reload);
    }, [refresh]);

    const recordBrief = useCallback(project => refresh({ action: "open", id: project }), [refresh]);
    const removeHistoryEntry = useCallback(project => refresh({ action: "remove", id: project }), [refresh]);
    const lastProjectId = history?.[0]?.id;
    const outletContext = useMemo(() => ({ recordBrief, removeHistoryEntry, lastProjectId }),
        [recordBrief, removeHistoryEntry, lastProjectId]);

    return (
        <div className={`app-shell${leftCollapsed ? " left-sidebar-collapsed" : ""}`}>
            <Sidebar collapsed={leftCollapsed} onToggle={() => setLeftCollapsed(value => !value)}
                history={history} onRemoveHistoryEntry={removeHistoryEntry} activeBriefId={activeBriefId} />
            <div className="app-content">
                {id && recent.id === id && recent.error && <div role="alert">
                    Recent projects could not sync. {recent.error}{" "}
                    <button type="button" onClick={() => refresh(recent.retry)}>Retry</button>
                </div>}
                <Outlet context={outletContext} />
            </div>
        </div>
    );
}
