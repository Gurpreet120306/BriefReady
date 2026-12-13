import { BrowserRouter, Route, Routes } from "react-router-dom";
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

export default function App() {
    return (
        <BrowserRouter>
            <AuthProvider>
                <Routes>
                    <Route path="/" element={<Home />} />
                    <Route path="/create" element={<RequireSession><GenerateBrief /></RequireSession>} />
                    <Route path="/login" element={<Login />} />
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