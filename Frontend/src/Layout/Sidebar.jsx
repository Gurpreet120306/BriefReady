import { NavLink } from "react-router-dom";
import AccountProfile from "../AccountProfile";
import { useAuth } from "../authContext";
import "./Sidebar.css";

export default function Sidebar({ collapsed, onToggle }) {
    const { user } = useAuth();

    return (
        <aside className="app-sidebar">
            <div className="sidebar-topline">
                <NavLink
                    to="/dashboard"
                    className="sidebar-brand"
                    aria-label="BriefReady dashboard"
                >
                    <span className="sidebar-brand-icon">
                        <i className="bi bi-bezier2" aria-hidden="true" />
                    </span>
                    <span className="sidebar-brand-copy">
                        Brief<span>Ready</span>
                    </span>
                </NavLink>

                <button
                    className="sidebar-toggle"
                    type="button"
                    onClick={onToggle}
                    aria-label={collapsed ? "Expand navigation sidebar" : "Collapse navigation sidebar"}
                    aria-expanded={!collapsed}
                >
                    <i
                        className={`bi ${collapsed ? "bi-chevron-right" : "bi-chevron-left"}`}
                        aria-hidden="true"
                    />
                </button>
            </div>

            <div className="sidebar-label">WORKSPACE</div>
            <nav className="sidebar-nav" aria-label="Workspace navigation">
                <NavLink
                    to="/dashboard"
                    end
                    className={({ isActive }) => `sidebar-link${isActive ? " active" : ""}`}
                >
                    <i className="bi bi-grid-1x2" aria-hidden="true" />
                    <span>Dashboard</span>
                </NavLink>

                <NavLink
                    to="/create"
                    className={({ isActive }) => `sidebar-link${isActive ? " active" : ""}`}
                >
                    <i className="bi bi-plus-square" aria-hidden="true" />
                    <span>New brief</span>
                </NavLink>
            </nav>

            <div className="sidebar-tip">
                <span className="tip-icon">
                    <i className="bi bi-lightbulb" aria-hidden="true" />
                </span>
                <strong>Clear briefs move work forward.</strong>
                <p>Resolve open decisions before the team starts building.</p>
            </div>

            {user && (
                <div className="sidebar-profile">
                    <AccountProfile />
                </div>
            )}

            {user === null && (
                <div className="sidebar-profile">
                    <NavLink to="/login" className="sidebar-link">
                        <i className="bi bi-box-arrow-in-right" aria-hidden="true" />
                        <span>Sign in</span>
                    </NavLink>
                </div>
            )}
        </aside>
    );
}