import { useEffect, useRef, useState } from "react";
import { AuthContext } from "./authContext";
import { authRequest } from "./authApi";

export default function AuthProvider({ children }) {
    // undefined = checking the session, null = signed out
    const [user, setUser] = useState(undefined);
    const sessionRead = useRef(null);

    useEffect(() => {
        let cancelled = false;

        sessionRead.current ??= authRequest("/me");
        sessionRead.current
            .then((profile) => {
                if (!cancelled) {
                    setUser((current) => current === undefined ? profile : current);
                }
            })
            .catch(() => {
                if (!cancelled) {
                    setUser((current) => current === undefined ? null : current);
                }
            });

        return () => {
            cancelled = true;
        };
    }, []);

    async function signOut() {
        await authRequest("/logout", {});
        setUser(null);
    }

    return (
        <AuthContext.Provider value={{ user, setUser, signOut }}>
            {children}
        </AuthContext.Provider>
    );
}
