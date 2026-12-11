import { useState } from "react";
import { Outlet } from "react-router-dom";
import Sidebar from "./Sidebar";
import "./Layout.css";

export default function Layout() {
    const [leftCollapsed, setLeftCollapsed] = useState(false);
    return <div className={`app-shell${leftCollapsed ? " left-sidebar-collapsed" : ""}`}><Sidebar collapsed={leftCollapsed} onToggle={() => setLeftCollapsed((value) => !value)} /><div className="app-content"><Outlet /></div></div>;
}
