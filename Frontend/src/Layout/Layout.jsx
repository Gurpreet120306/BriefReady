import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Outlet, useLocation, useMatch } from "react-router-dom";
import { useAuth } from "../authContext";
import { getBriefHistoryKey, readBriefHistory, useBriefId } from "../briefHistory";
import { createPortal } from "react-dom";
import DeskMessaging from "../DeskMessaging";
import { useMessagingInbox } from "../useMessagingInbox";
import GuestSignupPrompt from "../GuestSignupPrompt";
import DeskOnlineNotice from "../DeskOnlineNotice";
import { useAvailability } from "../availabilityPreference";
import { deskRequest } from "../deskApi";
import { useDeskLive } from "../useDeskLive";
import Sidebar from "./Sidebar";
import GenerateBrief from "../GenerateBrief";
import RequireSession from "../RequireSession";
import "./Layout.css";

export default function Layout() {
    const { pathname, search } = useLocation();
    const newBriefMain = useRef(null);
    const messagingPopup = useRef(null);
    const openDirectChat = useCallback((peer, trigger) => {
        messagingPopup.current?.openDirectChat(peer, trigger);
    }, []);
    const newBriefOpen = pathname === "/dashboard" && new URLSearchParams(search).get("new") === "brief";

    useLayoutEffect(() => {
        if (!newBriefOpen) return;
        newBriefMain.current?.focus({ preventScroll: true });
        window.scrollTo(0, 0);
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
    const availabilityMode = useAvailability(accountId);
    const showOnlineNotices = availabilityMode === "available" || (availabilityMode === "focus" && inDesk);
    const canUseDirectMessages = Boolean(user && !user.is_guest && ["client", "developer"].includes(user.role));

    useEffect(() => {
        if (!accountId || !canUseDirectMessages) return;
        const controller = new AbortController();
        let pending = false;

        async function markPresence() {
            if (document.hidden || pending || controller.signal.aborted) return;
            pending = true;
            try {
                await deskRequest("messages/presence", { method: "POST", signal: controller.signal });
            } catch {
                // Presence expires on its own if the connection is lost.
            } finally {
                pending = false;
            }
        }

        void markPresence();
        const timer = window.setInterval(markPresence, 25000);
        document.addEventListener("visibilitychange", markPresence);
        return () => {
            controller.abort();
            window.clearInterval(timer);
            document.removeEventListener("visibilitychange", markPresence);
        };
    }, [accountId, canUseDirectMessages]);
    const params = new URLSearchParams(search);
    const fullMessages = pathname === "/messages";
    const liveProjectId = fullMessages ? params.get("project") || lastProjectId
        : inDesk ? params.get("project") : activeBriefId || lastProjectId;
    useEffect(() => {
        if (!accountId || fullMessages) return;
        const mobile = window.matchMedia("(max-width: 700px)");
        let frame;
        function positionLauncher() {
            const dock = document.querySelector(".desk-inbox-dock");
            const launcher = dock?.querySelector(".desk-inbox-launcher");
            if (!dock || !launcher) return;
            dock.style.removeProperty("--desk-launcher-lift");
            if (!mobile.matches) return;
            const rect = launcher.getBoundingClientRect();
            const overlaps = [...document.querySelectorAll(".brief-export-dock")].map((actions) => actions.getBoundingClientRect())
                .filter((actions) => actions.width && actions.height && actions.left < rect.right && actions.right > rect.left
                    && actions.top < rect.bottom + 8 && actions.bottom > rect.top - 8);
            if (overlaps.length) {
                const offset = rect.bottom - Math.min(...overlaps.map(({ top }) => top)) + 8;
                const zoom = rect.height / launcher.offsetHeight || 1;
                dock.style.setProperty("--desk-launcher-lift", `${Math.max(0, Math.min(offset, rect.top - 8)) / zoom}px`);
            }
        }
        function schedule() {
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(positionLauncher);
        }
        const content = document.querySelector(".app-content");
        const observer = new ResizeObserver(schedule);
        if (content) observer.observe(content);
        const dock = document.querySelector(".desk-inbox-dock");
        if (dock) observer.observe(dock);
        window.addEventListener("scroll", schedule, { capture: true, passive: true });
        window.addEventListener("resize", schedule);
        schedule();
        return () => {
            observer.disconnect();
            cancelAnimationFrame(frame);
            window.removeEventListener("scroll", schedule, true);
            window.removeEventListener("resize", schedule);
            dock?.style.removeProperty("--desk-launcher-lift");
        };
    }, [accountId, fullMessages, pathname, search]);
    const liveDesk = useDeskLive(!newBriefOpen && (inDesk || (fullMessages && params.get("view") !== "direct") || (!fullMessages && user?.role === "developer")) ? liveProjectId : null, accountId);
    const messagingInbox = useMessagingInbox(user, liveDesk);
    const { total: unreadProjects, directUnread: unreadDirect } = messagingInbox;
    const outletContext = useMemo(() => ({
        recordBrief, removeHistoryEntry, lastProjectId, recentProjects: history, liveDesk, unreadProjects, unreadDirect, openDirectChat,
    }), [recordBrief, removeHistoryEntry, lastProjectId, history, liveDesk, unreadProjects, unreadDirect, openDirectChat]);

    return (
        <div className={`app-shell${leftCollapsed ? " left-sidebar-collapsed" : ""}`}>
            <Sidebar
                collapsed={leftCollapsed}
                onToggle={() => setLeftCollapsed((value) => !value)}
                activeBriefId={activeBriefId}
                lastProjectId={lastProjectId}
                newBriefOpen={newBriefOpen}
                unreadMessages={unreadProjects + unreadDirect}
            />
            <div className="app-content">
                {showOnlineNotices && !newBriefOpen && user?.role === "developer" && liveProjectId && (
                    <DeskOnlineNotice key={`${accountId}:${liveProjectId}`} projectId={liveProjectId}
                        accountId={accountId} workspace={liveDesk.workspace} checkedAt={liveDesk.checkedAt} />
                )}
                {newBriefOpen ? (
                    <main id="workspace-new-brief" className="workspace-new-brief" ref={newBriefMain} tabIndex={-1} aria-label="New brief">
                        <RequireSession><GenerateBrief /></RequireSession>
                    </main>
                ) : <Outlet context={outletContext} />}
            </div>
            {user && !fullMessages && createPortal(
                user.is_guest ? <aside className="desk-inbox-dock" aria-label="Workspace messaging">
                    <GuestSignupPrompt title="Sign in to use Messages" autoOpen={false}
                        triggerLabel="Messages" triggerClassName="desk-inbox-launcher"
                        triggerContent={<><i className="bi bi-chat-left-text" aria-hidden="true" /> Messages</>}>
                        Sign in to message developers and collaborate on your projects.
                    </GuestSignupPrompt>
                </aside> : <DeskMessaging key={accountId} user={user} liveDesk={liveDesk}
                    inbox={messagingInbox} popupRef={messagingPopup} />,
                document.body,
            )}
        </div>
    );
}
