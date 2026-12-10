import { Outlet } from "react-router-dom"
import Sidebar from "./Sidebar"

export default function Layout() {
    return (
        <>
            <div className="container-fluid bg-secondary">
                <div className="row">
                    <Sidebar />
                    <Outlet />
                </div>
            </div>
        </>
    )
}