import { BrowserRouter, Route, Routes } from "react-router-dom";
import AuthProvider from "./AuthProvider";
import Dashboard from "./Dashboard";
import GenerateBrief from "./GenerateBrief";
import Home from "./Home";
import Layout from "./Layout/Layout";
import Login from "./Login";
import Register from "./Register";

export default function App() {
    return (
        <BrowserRouter>
            <AuthProvider>
                <Routes>
                    <Route path="/" element={<Home />} />
                    <Route path="/create" element={<GenerateBrief />} />
                    <Route path="/login" element={<Login />} />
                    <Route path="/register" element={<Register />} />

                    <Route path="/dashboard" element={<Layout />}>
                        <Route index element={<Dashboard />} />
                    </Route>

                    <Route path=":briefId" element={<Dashboard />} />
                </Routes>
            </AuthProvider>
        </BrowserRouter>
    );
}