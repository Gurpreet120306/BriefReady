import { useEffect, useRef } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import AddPassword from "./AddPassword";
import AuthProvider from "./AuthProvider";
import Dashboard from "./Dashboard";
import Desk from "./Desk";
import Messages from "./Messages";
import DeskPresence from "./DeskPresence";
import Home from "./Home";
import GuidedTour from "./GuidedTour";
import Layout from "./Layout/Layout";
import Login from "./Login";
import ForgotPassword from "./ForgotPassword";
import GuestAccount from "./GuestAccount";
import Profile from "./Profile";
import Settings from "./Settings";
import MyProjects from "./MyProjects";
import RequireSession from "./RequireSession";
import Register from "./Register";
import { useAuth } from "./authContext";
import { pendingInvitation } from "./invitationResume";

function ResumeInvitation() {
    const { user } = useAuth();
    const { pathname } = useLocation();
    const navigate = useNavigate();
    useEffect(() => {
        if (pathname !== "/" || !user) return;
        const destination = pendingInvitation(true);
        if (destination) navigate(destination, { replace: true });
    }, [navigate, pathname, user]);
    return null;
}

function submitTextareaOnEnter(event) {
    const field = event.target;
    if (event.key !== "Enter" || event.defaultPrevented || event.isComposing || event.keyCode === 229
        || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey
        || !(field instanceof HTMLTextAreaElement) || field.readOnly || field.matches(":disabled")
        || field.hasAttribute("data-enter-newline")) return;

    const form = field.form;
    const submitter = form && Array.from(form.elements).find((control) => control.type === "submit");
    if (!submitter) return;

    event.preventDefault();
    if (!event.repeat && !submitter.matches(":disabled")) form.requestSubmit(submitter);
}

function PageTransition({ children }) {
    const { pathname, search } = useLocation();
    const view = pathname.startsWith("/dashboard") ? new URLSearchParams(search).get("view") || "" : "";
    const content = useRef(null);
    const previous = useRef({ pathname, view });

    useEffect(() => {
        const pageChanged = previous.current.pathname !== pathname;
        const viewChanged = previous.current.view !== view;
        previous.current = { pathname, view };
        if ((!pageChanged && !viewChanged) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

        const selector = pageChanged ? "main"
            : pathname === "/dashboard/desk" ? ".desk-panel-body"
            : ".workspace-brief-page:not([hidden]), .dashboard-detail:not([hidden])";
        const panels = Array.from(content.current.querySelectorAll(selector)).filter((panel) => pageChanged || panel.parentElement?.matches("main"));
        if (!pageChanged && pathname === "/dashboard/desk") {
            const panel = content.current.querySelector(selector);
            if (panel) panels.push(panel);
        }
        const animations = panels.map((panel) => panel.animate(
            [{ opacity: 0.65 }, { opacity: 1 }],
            { duration: 220, easing: "ease-out" },
        ));
        return () => animations.forEach((animation) => animation.cancel());
    }, [pathname, view]);

    return <div ref={content}>{children}</div>;
}

export default function App() {
    useEffect(() => {
        document.addEventListener("keydown", submitTextareaOnEnter);
        return () => document.removeEventListener("keydown", submitTextareaOnEnter);
    }, []);

    return (
        <BrowserRouter>
            <AuthProvider>
                <ResumeInvitation />
                <DeskPresence />
                <GuidedTour />
                <PageTransition>
                    <Routes>
                        <Route path="/" element={<Home />} />
                        <Route path="/create" element={<Navigate to="/dashboard?new=brief" replace />} />
                        <Route path="/login" element={<Login />} />
                        <Route path="/forgot-password" element={<ForgotPassword />} />
                        <Route path="/guest" element={<Navigate to="/login" replace />} />
                        <Route path="/account/upgrade" element={<GuestAccount />} />
                        <Route path="/account/password" element={<RequireSession><AddPassword /></RequireSession>} />
                        <Route path="/register" element={<Register />} />
                        <Route element={<Layout />}>
                            <Route path="/dashboard" element={<Dashboard />} />
                            <Route path="/messages" element={<RequireSession><Messages /></RequireSession>} />
                            <Route path="/dashboard/desk" element={<RequireSession><Desk /></RequireSession>} />
                            <Route path="/dashboard/:briefId" element={<Dashboard />} />
                            <Route path="/projects" element={<RequireSession><MyProjects /></RequireSession>} />
                            <Route path="/profile" element={<Profile />} />
                            <Route path="/settings" element={<RequireSession><Settings /></RequireSession>} />
                        </Route>
                    </Routes>
                </PageTransition>
            </AuthProvider>
        </BrowserRouter>
    );
}
