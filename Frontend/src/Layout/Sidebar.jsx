import { useRef, useState } from "react";
import { Link, NavLink, useMatch } from "react-router-dom";
import AccountProfile from "../AccountProfile";
import AccountLoading from "../AccountLoading";
import { useAuth } from "../authContext";
import Brand from "../Brand";
import "./Sidebar.css";

export default function Sidebar({ collapsed, onToggle, history, onRemoveHistoryEntry, activeBriefId }) {
    const { user } = useAuth();
    const historyToggle = useRef(null);
    const [historyOpen, setHistoryOpen] = useState(true);
    const workspaceActive = Boolean(useMatch("/dashboard/*"));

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
        <aside className="app-sidebar">
            <div className="sidebar-topline">
                <Brand className="sidebar-brand" />
                <button
                    className="sidebar-toggle"
                    type="button"
                    onClick={onToggle}
                    aria-label={collapsed ? "Expand navigation sidebar" : "Collapse navigation sidebar"}
                    aria-expanded={!collapsed}
                    aria-controls="workspace-navigation"
                >
                    <i className="bi bi-layout-sidebar-inset" aria-hidden="true" />
                </button>
            </div>
            <nav id="workspace-navigation" className="sidebar-nav" aria-label="Workspace navigation">
                <div className="sidebar-primary">
                    <Link to="/dashboard" className={`sidebar-link${workspaceActive ? " active" : ""}`} aria-current={workspaceActive ? "page" : undefined} aria-label="Workspace">
                        <i className="bi bi-grid-1x2" aria-hidden="true" /><span>Workspace</span>
                    </Link>
                    {user && (
                        <NavLink
                            to="/projects"
                            className={({ isActive }) => `sidebar-link${isActive ? " active" : ""}`}
                            aria-label="My Projects"
                        >
                            <i className="bi bi-folder2-open" aria-hidden="true" /><span>My Projects</span>
                        </NavLink>
                    )}
                    <NavLink to="/create" className="button button-primary sidebar-new-brief" aria-label="New brief">
                        <i className="bi bi-plus-square" aria-hidden="true" /><span>New brief</span>
                    </NavLink>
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
                                Recent projects<i className={`bi ${historyOpen ? "bi-chevron-up" : "bi-chevron-down"}`} aria-hidden="true" />
                            </button>
                        </h2>
                        <div className="sidebar-history-items" id="sidebar-history-items" hidden={!historyOpen}>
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
                    </section>
                )}
                <div className="sidebar-account">
                    {user === undefined ? <AccountLoading linkToProfile /> : user ? <AccountProfile linkToProfile /> : (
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
