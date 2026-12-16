import { useLayoutEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation, useMatch } from "react-router-dom";
import AccountProfile from "../AccountProfile";
import { useAuth } from "../authContext";
import Brand from "../Brand";
import "./Sidebar.css";

export default function Sidebar({ collapsed, onToggle, history, onRemoveHistoryEntry, activeBriefId, onNewBrief, newBriefOpen }) {
    const { user } = useAuth();
    const historyToggle = useRef(null);
    const sidebar = useRef(null);
    const previousPositions = useRef(null);
    const layoutAnimations = useRef([]);
    const [historyOpen, setHistoryOpen] = useState(() => !window.matchMedia("(max-width: 700px)").matches);
    const deskActive = Boolean(useMatch("/dashboard/desk"));
    const { search } = useLocation();
    const workspaceMatch = useMatch("/dashboard/*");
    const workspaceActive = Boolean(workspaceMatch && !deskActive);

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

    function removeHistoryEntry(event, id, title) {
        if (!window.confirm(`Remove “${title}” from Recent projects? You can still open it from My Projects.`)) return;
        const button = event.currentTarget;
        if (button.matches(":focus-visible")) {
            const row = button.closest("li");
            const adjacentRow = row.nextElementSibling ?? row.previousElementSibling;
            const focusTarget = adjacentRow?.querySelector("a") ?? historyToggle.current;
            focusTarget?.focus();
        }
        onRemoveHistoryEntry(id);
    }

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
                    <button type="button" className="button button-primary sidebar-new-brief" aria-label="New brief"
                        aria-expanded={newBriefOpen} aria-controls={newBriefOpen ? "workspace-new-brief" : undefined} onClick={onNewBrief}>
                        <i className="bi bi-plus-square" aria-hidden="true" /><span>New brief</span>
                    </button>
                    <Link to="/dashboard" className={`sidebar-link${workspaceActive ? " active" : ""}`} aria-current={workspaceActive ? "page" : undefined} aria-label="Workspace">
                        <i className="bi bi-grid-1x2" aria-hidden="true" /><span>Workspace</span>
                    </Link>
                    <NavLink
                        to={{ pathname: "/dashboard/desk", search: deskActive ? search : activeBriefId ? `?project=${encodeURIComponent(activeBriefId)}` : "" }}
                        className={({ isActive }) => `sidebar-link${isActive ? " active" : ""}`}
                        aria-label="Desk"
                    >
                        <i className="bi bi-people" aria-hidden="true" /><span>Desk</span>
                    </NavLink>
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
                {history && (
                    <section className="sidebar-history" aria-labelledby="sidebar-history-heading">
                        <h2 id="sidebar-history-heading">
                            <button
                                ref={historyToggle}
                                className="sidebar-history-toggle"
                                type="button"
                                aria-expanded={historyOpen}
                                aria-controls="sidebar-history-items"
                                onClick={() => setHistoryOpen((open) => !open)}
                            >
                                Recent projects<i className="bi bi-chevron-down sidebar-history-chevron" aria-hidden="true" />
                            </button>
                        </h2>
                        <div className="sidebar-history-fold" id="sidebar-history-items" inert={!historyOpen}>
                            <div className="sidebar-history-items">
                                {history.length ? (
                                    <ul className="sidebar-history-list">
                                        {history.map(({ id, title }) => (
                                            <li key={id} className="sidebar-history-row">
                                                <Link
                                                    className={`sidebar-link${activeBriefId === id ? " active" : ""}`}
                                                    to={`/dashboard?id=${encodeURIComponent(id)}`}
                                                    aria-current={activeBriefId === id ? "page" : undefined}
                                                    title={title}
                                                >
                                                    <i className="bi bi-chat-left-text" aria-hidden="true" />
                                                    <span>{title}</span>
                                                </Link>
                                                <button
                                                    className="sidebar-history-remove"
                                                    type="button"
                                                    aria-label={`Remove ${title} from Recent projects`}
                                                    title="Remove from Recent projects"
                                                    onClick={(event) => removeHistoryEntry(event, id, title)}
                                                >
                                                    <i className="bi bi-x-lg" aria-hidden="true" />
                                                </button>
                                            </li>
                                        ))}
                                    </ul>
                                ) : <p>No recent projects yet.</p>}
                            </div>
                        </div>
                    </section>
                )}
                <div className="sidebar-account">
                    {user ? <AccountProfile linkToProfile /> : (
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
