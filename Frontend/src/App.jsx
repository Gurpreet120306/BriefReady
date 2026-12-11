import { BrowserRouter, Routes, Route } from "react-router-dom";
import Layout from "./Layout/Layout";
import Dashboard from "./Dashboard";
import Home from "./Home";
import Login from "./Login";
import GenerateBrief from "./GenerateBrief";
import Register from "./Register";

export default function App() {
    return (
        <BrowserRouter>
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
        </BrowserRouter>
    )
}
