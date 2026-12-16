import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Outlet, useLocation, useMatch } from "react-router-dom";
import { useAuth } from "../authContext";
import { getBriefHistoryKey, readBriefHistory, useBriefId } from "../briefHistory";
import DeskOnlineNotice from "../DeskOnlineNotice";
import { useDeskLive } from "../useDeskLive";
import Sidebar from "./Sidebar";
import GenerateBrief from "../GenerateBrief";
import RequireSession from "../RequireSession";
import "./Layout.css";

export default function Layout() {
    const { pathname, search, key: locationKey } = useLocation();
    const newBriefMain = useRef(null);
    const [newBriefLocation, setNewBriefLocation] = useState(null);
    const dashboardCreation = pathname === "/dashboard" && new URLSearchParams(search).get("new") === "brief";
    const newBriefOpen = newBriefLocation === locationKey || dashboardCreation;
    const openNewBrief = useCallback(() => {
        setNewBriefLocation(locationKey);
    }, [locationKey]);

    useLayoutEffect(() => {
        if (newBriefOpen) newBriefMain.current?.focus();
    }, [newBriefOpen]);

    const [leftCollapsed, setLeftCollapsed] = useState(false);
    const [sessionHistory, setSessionHistory] = useState({});
    const { user } = useAuth();
    const activeBriefId = useBriefId();
    const inDesk = useMatch("/dashboard/desk");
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
        recordBrief, removeHistoryEntry, lastProjectId, recentProjects: history, liveDesk, openNewBrief,
    }), [recordBrief, removeHistoryEntry, lastProjectId, history, liveDesk, openNewBrief]);

    return (
        <div className={`app-shell${leftCollapsed ? " left-sidebar-collapsed" : ""}`}>
            <Sidebar
                collapsed={leftCollapsed}
                onToggle={() => setLeftCollapsed((value) => !value)}
                history={history}
                onRemoveHistoryEntry={removeHistoryEntry}
                activeBriefId={activeBriefId}
                onNewBrief={openNewBrief}
                newBriefOpen={newBriefOpen}
            />
            <div className="app-content">
                {user?.role === "developer" && liveProjectId && (
                    <DeskOnlineNotice key={`${accountId}:${liveProjectId}`} projectId={liveProjectId}
                        accountId={accountId} workspace={liveDesk.workspace} checkedAt={liveDesk.checkedAt} />
                )}
                <div hidden={newBriefOpen} className={newBriefOpen ? undefined : "workspace-current-page"}>
                    {!dashboardCreation && <Outlet context={outletContext} />}
                </div>
                {newBriefOpen && <main id="workspace-new-brief" className="workspace-new-brief"
                    ref={newBriefMain} tabIndex={-1} aria-label="New brief">
                    <RequireSession><GenerateBrief onBriefCreated={() => setNewBriefLocation(null)} /></RequireSession>
                </main>}
            </div>
        </div>
    );
}
