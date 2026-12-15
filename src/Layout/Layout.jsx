import { useCallback, useEffect, useMemo, useState } from "react";
import { Outlet, useLocation, useMatch } from "react-router-dom";
import { useAuth } from "../authContext";
import { getBriefHistoryKey, readBriefHistory, useBriefId } from "../briefHistory";
import DeskOnlineNotice from "../DeskOnlineNotice";
import { useDeskLive } from "../useDeskLive";
import Sidebar from "./Sidebar";
import "./Layout.css";

export default function Layout() {
    const [leftCollapsed, setLeftCollapsed] = useState(false);
    const [sessionHistory, setSessionHistory] = useState({});
    const { user } = useAuth();
    const activeBriefId = useBriefId();
    const inDesk = useMatch("/dashboard/desk");
    const { search } = useLocation();
    const storageKey = getBriefHistoryKey(user);
    const storedHistory = useMemo(() => readBriefHistory(storageKey), [storageKey]);
    const changedHistory = sessionHistory[storageKey];
    const history = useMemo(() => storageKey ? (changedHistory ?? storedHistory).filter((entry) => !entry.removed) : null, [storageKey, changedHistory, storedHistory]);

    useEffect(() => {
        if (!storageKey || !changedHistory) return;
        try {
            localStorage.setItem(storageKey, JSON.stringify(changedHistory));
        } catch {
            // Keep the history available in this session when storage is unavailable.
        }
    }, [storageKey, changedHistory]);

    const recordBrief = useCallback((id, title) => {
        if (!storageKey) return;
        setSessionHistory((current) => {
            const entries = current[storageKey] ?? storedHistory;
            if (entries.some((entry) => entry.id === id && entry.removed)) return current;
            if (entries[0]?.id === id && entries[0].title === title) return current;
            return {
                ...current,
                [storageKey]: [{ id, title }, ...entries.filter((entry) => entry.id !== id)],
            };
        });
    }, [storageKey, storedHistory]);

    const removeHistoryEntry = useCallback((id) => {
        if (!storageKey) return;
        setSessionHistory((current) => ({
            ...current,
            // Keep only the ID so opening this project cannot restore the deleted history entry.
            [storageKey]: [{ id, removed: true }, ...(current[storageKey] ?? storedHistory).filter((entry) => entry.id !== id)],
        }));
    }, [storageKey, storedHistory]);

    const lastProjectId = history?.[0]?.id;
    const accountId = String(user?.id ?? user?.email ?? "");
    const liveProjectId = inDesk ? new URLSearchParams(search).get("project") : activeBriefId || lastProjectId;
    const liveDesk = useDeskLive(inDesk || user?.role === "developer" ? liveProjectId : null, accountId);
    const outletContext = useMemo(() => ({
        recordBrief, removeHistoryEntry, lastProjectId, recentProjects: history, liveDesk,
    }), [recordBrief, removeHistoryEntry, lastProjectId, history, liveDesk]);

    return (
        <div className={`app-shell${leftCollapsed ? " left-sidebar-collapsed" : ""}`}>
            <Sidebar
                collapsed={leftCollapsed}
                onToggle={() => setLeftCollapsed((value) => !value)}
                history={history}
                onRemoveHistoryEntry={removeHistoryEntry}
                activeBriefId={activeBriefId}
            />
            <div className="app-content">
                {user?.role === "developer" && liveProjectId && (
                    <DeskOnlineNotice key={`${accountId}:${liveProjectId}`} projectId={liveProjectId}
                        accountId={accountId} workspace={liveDesk.workspace} checkedAt={liveDesk.checkedAt} />
                )}
                <Outlet context={outletContext} />
            </div>
        </div>
    );
}
