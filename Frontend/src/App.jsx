import { useEffect } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import AddPassword from "./AddPassword";
import AuthProvider from "./AuthProvider";
import Dashboard from "./Dashboard";
import GenerateBrief from "./GenerateBrief";
import Home from "./Home";
import Layout from "./Layout/Layout";
import Login from "./Login";
import Profile from "./Profile";
import MyProjects from "./MyProjects";
import RequireSession from "./RequireSession";
import Register from "./Register";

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

export default function App() {
    useEffect(() => {
        document.addEventListener("keydown", submitTextareaOnEnter);
        return () => document.removeEventListener("keydown", submitTextareaOnEnter);
    }, []);

    return (
        <BrowserRouter>
            <AuthProvider>
                <Routes>
                    <Route path="/" element={<Home />} />
                    <Route path="/create" element={<RequireSession><GenerateBrief /></RequireSession>} />
                    <Route path="/login" element={<Login />} />
                    <Route path="/account/password" element={<RequireSession><AddPassword /></RequireSession>} />
                    <Route path="/register" element={<Register />} />
                    <Route element={<Layout />}>
                        <Route path="/dashboard" element={<Dashboard />} />
                        <Route path="/dashboard/:briefId" element={<Dashboard />} />
                        <Route path="/projects" element={<RequireSession><MyProjects /></RequireSession>} />
                        <Route path="/profile" element={<Profile />} />
                    </Route>
                </Routes>
            </AuthProvider>
        </BrowserRouter>
    );
}