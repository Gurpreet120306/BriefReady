import LoadingBook from "./LoadingBook";
import { Fragment } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "./authContext";

export default function RequireSession({ children }) {
    const { user } = useAuth();
    const { pathname, search } = useLocation();

    if (user === undefined) return <LoadingBook>Checking your session…</LoadingBook>;
    if (!user) {
        return <Navigate to="/login" replace state={{ returnTo: pathname + search }} />;
    }
    return <Fragment key={user.id}>{children}</Fragment>;
}
