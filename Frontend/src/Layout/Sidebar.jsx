import { NavLink } from "react-router-dom";
import "./Sidebar.css";

export default function Sidebar({ collapsed, onToggle }) {
    return (
        <aside className="app-sidebar">
            <div className="sidebar-topline">
                <NavLink to="/dashboard" className="sidebar-brand" aria-label="BriefReady dashboard">
                    <span className="sidebar-brand-icon"><i className="bi bi-bezier2" /></span><span className="sidebar-brand-copy">Brief<span>Ready</span></span>
                </NavLink>
                <button className="sidebar-toggle" type="button" onClick={onToggle} aria-label={collapsed ? "Expand navigation sidebar" : "Collapse navigation sidebar"} aria-expanded={!collapsed}><i className={`bi ${collapsed ? "bi-chevron-right" : "bi-chevron-left"}`} /></button>
            </div>
            <div className="sidebar-label">WORKSPACE</div>
            <nav className="sidebar-nav" aria-label="Main navigation">
                <NavLink to="/dashboard" end className={({ isActive }) => `sidebar-link${isActive ? " active" : ""}`}><i className="bi bi-grid-1x2" /><span>Dashboard</span></NavLink>
                <NavLink to="/create" className={({ isActive }) => `sidebar-link${isActive ? " active" : ""}`}><i className="bi bi-plus-square" /><span>New brief</span></NavLink>
            </nav>
            <div className="sidebar-tip"><span className="tip-icon"><i className="bi bi-lightbulb" /></span><strong>Clear briefs move work forward.</strong><p>Resolve open decisions before the team starts building.</p></div>
            <div className="sidebar-profile"><span className="profile-avatar">JD</span><span className="profile-copy"><strong>Project workspace</strong><small>Free plan</small></span><button type="button" aria-label="Workspace options"><i className="bi bi-three-dots" /></button></div>
        </aside>
    );
}
