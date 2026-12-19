import { useLayoutEffect, useRef } from "react";
import { Link, NavLink, useLocation, useMatch } from "react-router-dom";
import AccountProfile from "../AccountProfile";
import { useAuth } from "../authContext";
import Brand from "../Brand";
import ThemeToggle from "../ThemeToggle";
import LoadingBook from "../LoadingBook";
import { useWorkspaceBriefIntent } from "../useWorkspaceBriefIntent";
import "./Sidebar.css";

export default function Sidebar({ collapsed, onToggle, activeBriefId, lastProjectId, newBriefOpen, unreadMessages }) {
    const { user } = useAuth();
    const sidebar = useRef(null);
    const previousPositions = useRef(null);
    const layoutAnimations = useRef([]);
    const deskActive = Boolean(useMatch("/dashboard/desk"));
    const { search } = useLocation();
    const workspaceMatch = useMatch("/dashboard/*");
    const workspaceActive = Boolean(workspaceMatch && !deskActive && !newBriefOpen);
    const workspaceIntent = useWorkspaceBriefIntent(user?.id, workspaceActive && activeBriefId === lastProjectId ? null : lastProjectId);

    function toggleSidebar() {
        if (window.matchMedia("(width > 700px) and (prefers-reduced-motion: no-preference)").matches) {
            const controls = sidebar.current.querySelectorAll(".sidebar-brand, .sidebar-toggle, .sidebar-primary");
            previousPositions.current = Array.from(controls, (control) => [control, control.getBoundingClientRect().top]);
        }
        onToggle();
    }

    useLayoutEffect(() => {
        const positions = previousPositions.current;
        previousPositions.current = null;
        if (!positions) return;

        layoutAnimations.current.forEach((animation) => animation.cancel());
        layoutAnimations.current = positions.flatMap(([control, previousTop]) => {
            const offset = previousTop - control.getBoundingClientRect().top;
            return Math.abs(offset) < 1 ? [] : [control.animate(
                [{ translate: `0 ${offset}px` }, { translate: "0 0" }],
                { duration: 320, easing: "cubic-bezier(.25, .8, .25, 1)" },
            )];
        });
    }, [collapsed]);

    return (
        <aside className="app-sidebar" ref={sidebar}>
            <div className="sidebar-topline">
                <Brand className="sidebar-brand" />
                <button
                    className="sidebar-toggle"
                    type="button"
                    onClick={toggleSidebar}
                    aria-label={collapsed ? "Expand navigation sidebar" : "Collapse navigation sidebar"}
                    aria-expanded={!collapsed}
                    aria-controls="workspace-navigation"
                >
                    <i className="bi bi-layout-sidebar-inset" aria-hidden="true" />
                </button>
            </div>
            <nav id="workspace-navigation" className="sidebar-nav" aria-label="Workspace navigation">
                <div className="sidebar-primary">
                    <Link to="/dashboard?new=brief" className="button button-primary sidebar-new-brief" aria-label="New brief"
                        aria-current={newBriefOpen ? "page" : undefined}>
                        <i className="bi bi-plus-square" aria-hidden="true" /><span>New brief</span>
                    </Link>
                    <Link to={lastProjectId ? `/dashboard?id=${encodeURIComponent(lastProjectId)}` : "/dashboard"}
                        className={`sidebar-link${workspaceActive ? " active" : ""}`} aria-current={workspaceActive ? "page" : undefined}
                        aria-label="Workspace" {...workspaceIntent}>
                        <i className="bi bi-grid-1x2" aria-hidden="true" /><span>Workspace</span>
                    </Link>
                    <NavLink
                        to={{ pathname: "/dashboard/desk", search: deskActive ? search : activeBriefId ? `?project=${encodeURIComponent(activeBriefId)}` : "" }}
                        className={({ isActive }) => `sidebar-link${isActive ? " active" : ""}`}
                        aria-label="Desk"
                    >
                        <i className="bi bi-people" aria-hidden="true" /><span>Desk</span>
                    </NavLink>
                    {user && <NavLink to="/messages" aria-label={unreadMessages ? `Messages, ${unreadMessages} unread` : "Messages"}
                        className={({ isActive }) => `sidebar-link sidebar-messages-link${isActive ? " active" : ""}`}>
                        <i className="bi bi-chat-left-text" aria-hidden="true" /><span>Messages</span>
                        {unreadMessages > 0 && <small className="sidebar-message-count" aria-hidden="true">
                            {unreadMessages > 99 ? "99+" : unreadMessages}
                        </small>}
                    </NavLink>}
                    {user && (
                        <NavLink
                            to="/projects"
                            className={({ isActive }) => `sidebar-link${isActive ? " active" : ""}`}
                            aria-label="My Projects"
                        >
                            <i className="bi bi-folder2-open" aria-hidden="true" /><span>My Projects</span>
                        </NavLink>
                    )}
                </div>
                <div className="sidebar-account">
                    {user === undefined ? <LoadingBook inline>Loading account…</LoadingBook> : user ? (
                        <div className="sidebar-account-controls">
                            <AccountProfile linkToProfile showThemeToggle={false} showProfileViewer={!collapsed} />
                            <ThemeToggle compact />
                        </div>
                    ) : (
                        <>
                            <NavLink to="/profile" className="sidebar-link sidebar-account-link" aria-label="Profile">
                                <i className="bi bi-person" aria-hidden="true" /><span>Profile</span>
                            </NavLink>
                            <NavLink to="/login" className="sidebar-link sidebar-account-link" aria-label="Sign in">
                                <i className="bi bi-box-arrow-in-right" aria-hidden="true" /><span>Sign in</span>
                            </NavLink>
                        </>
                    )}
                </div>
            </nav>
        </aside>
    );
}
