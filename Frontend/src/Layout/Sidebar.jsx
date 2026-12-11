import { NavLink } from "react-router-dom";
import AccountProfile from "../AccountProfile";
import { useAuth } from "../authContext";
import Brand from "../Brand";
import "./Sidebar.css";

export default function Sidebar({ collapsed, onToggle }) {
    const { user } = useAuth();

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
                    <i className={`bi ${collapsed ? "bi-chevron-right" : "bi-chevron-left"}`} aria-hidden="true" />
                </button>
            </div>
            <nav id="workspace-navigation" className="sidebar-nav" aria-label="Workspace navigation">
                <div className="sidebar-primary">
                    <NavLink to="/dashboard" className="sidebar-link" aria-label="Workspace">
                        <i className="bi bi-grid-1x2" aria-hidden="true" /><span>Workspace</span>
                    </NavLink>
                    <NavLink to="/create" className="sidebar-link" aria-label="New brief">
                        <i className="bi bi-plus-square" aria-hidden="true" /><span>New brief</span>
                    </NavLink>
                </div>
                <div className="sidebar-account">
                    <NavLink to="/profile" className="sidebar-link" aria-label="Profile">
                        <i className="bi bi-person-circle" aria-hidden="true" /><span>Profile</span>
                    </NavLink>
                    {user && <AccountProfile />}
                    {user === null && (
                        <NavLink to="/login" className="sidebar-link" aria-label="Sign in">
                            <i className="bi bi-box-arrow-in-right" aria-hidden="true" /><span>Sign in</span>
                        </NavLink>
                    )}
                </div>
            </nav>
        </aside>
    );
}