import { useCallback, useEffect, useMemo, useState } from "react";
import { Outlet } from "react-router-dom";
import { useAuth } from "../authContext";
import { getBriefHistoryKey, readBriefHistory, useBriefId } from "../briefHistory";
import Sidebar from "./Sidebar";
import "./Layout.css";

export default function Layout() {
    const [leftCollapsed, setLeftCollapsed] = useState(false);
    const [sessionHistory, setSessionHistory] = useState({});
    const { user } = useAuth();
    const activeBriefId = useBriefId();
    const storageKey = getBriefHistoryKey(user);
    const storedHistory = useMemo(() => readBriefHistory(storageKey), [storageKey]);
    const changedHistory = sessionHistory[storageKey];
    const history = storageKey ? (changedHistory ?? storedHistory).filter((entry) => !entry.removed) : null;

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
    const outletContext = useMemo(() => ({ recordBrief, removeHistoryEntry, lastProjectId }), [recordBrief, removeHistoryEntry, lastProjectId]);

    return (
        <div className={`app-shell${leftCollapsed ? " left-sidebar-collapsed" : ""}`}>
            <Sidebar
                collapsed={leftCollapsed}
                onToggle={() => setLeftCollapsed((value) => !value)}
                history={history}
                onRemoveHistoryEntry={removeHistoryEntry}
                activeBriefId={activeBriefId}
            />
            <div className="app-content"><Outlet context={outletContext} /></div>
        </div>
    );
}
