import { useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import AuthLayout from "./AuthLayout";
import { authRequest, googleAuthUrl } from "./authApi";
import { useAuth } from "./authContext";

export default function Login() {
    const navigate = useNavigate();
    const { setUser } = useAuth();
    const { state } = useLocation();
    const [searchParams] = useSearchParams();

    const [showPassword, setShowPassword] = useState(false);
    const [notice, setNotice] = useState(state?.message || "");
    const [error, setError] = useState("");
    const [pending, setPending] = useState(false);

    const selectedRole = searchParams.get("role");
    const role = ["developer", "client"].includes(selectedRole)
        ? selectedRole
        : null;
    const registerUrl = role ? `/register?role=${role}` : "/register";

    let heading = "Sign in to your workspace";
    if (role === "developer") heading = "Developer sign-in";
    if (role === "client") heading = "Client sign-in";

    function clearMessages() {
        setNotice("");
        setError("");
    }

    async function handleSubmit(event) {
        event.preventDefault();
        clearMessages();

        const fields = new FormData(event.currentTarget);
        setPending(true);

        try {
            const user = await authRequest("/login", {
                email: fields.get("email").trim(),
                password: fields.get("password"),
                remember: fields.has("remember"),
                role,
            });

            setUser(user);
            const returnTo = state?.returnTo;
            const canReturn = typeof returnTo === "string" &&
                /^\/(?:create|projects|dashboard)(?:[/?]|$)/.test(returnTo) &&
                !returnTo.includes("\\");
            navigate(canReturn ? returnTo : user.role === "client" ? "/create" : "/dashboard", {
                replace: true,
            });
        } catch (signInError) {
            setError(signInError.message || "Unable to sign in. Try again.");
        } finally {
            setPending(false);
        }
    }

    return (
        <AuthLayout
            heading={<>Pick up where you <em>left off.</em></>}
            title={heading}
            intro="Use your work email to access your workspace."
        >
            <nav className="d-flex flex-wrap gap-3 mb-2" aria-label="Sign-in options">
                <Link
                    to="/login?role=developer"
                    aria-current={role === "developer" ? "page" : undefined}
                    className={`text-link${role === "developer" ? " text-decoration-underline" : ""}`}
                    onClick={clearMessages}
                >
                    Developer Login
                </Link>
                <Link
                    to="/login?role=client"
                    aria-current={role === "client" ? "page" : undefined}
                    className={`text-link${role === "client" ? " text-decoration-underline" : ""}`}
                    onClick={clearMessages}
                >
                    Client Login
                </Link>
            </nav>

            <a className="google-button" href={googleAuthUrl("login", role)}>
                <svg viewBox="0 0 20 20" aria-hidden="true"><path fill="#4285F4" d="M19.6 10.23c0-.68-.06-1.36-.18-2.02H10v3.82h5.38a4.6 4.6 0 0 1-2 3v2.48h3.23c1.9-1.75 3-4.34 3-7.28Z"/><path fill="#34A853" d="M10 20c2.7 0 4.98-.9 6.64-2.49l-3.23-2.48c-.9.6-2.04.96-3.41.96-2.62 0-4.85-1.77-5.65-4.15H1.02v2.56A10 10 0 0 0 10 20Z"/><path fill="#FBBC05" d="M4.35 11.84a6 6 0 0 1 0-3.68V5.6H1.02a10 10 0 0 0 0 8.8l3.33-2.56Z"/><path fill="#EA4335" d="M10 4.01c1.47 0 2.79.5 3.83 1.52l2.87-2.87C14.97 1.02 12.7 0 10 0a10 10 0 0 0-8.98 5.6l3.33 2.56C5.15 5.78 7.38 4.01 10 4.01Z"/></svg>
                Continue with Google
            </a>

            <div className="form-divider"><span />or continue with email<span /></div>

            <form className="login-form" onSubmit={handleSubmit}>
                <label htmlFor="login-email">Work email</label>
                <div className="input-wrap"><i className="bi bi-envelope" aria-hidden="true" /><input id="login-email" name="email" type="email" placeholder="you@company.com" autoComplete="email" required /></div>

                <div className="password-label"><label htmlFor="login-password">Password</label><button type="button" className="text-link" onClick={() => setNotice("Password reset is not available yet.")}>Forgot password?</button></div>
                <div className="input-wrap"><i className="bi bi-lock" aria-hidden="true" /><input id="login-password" name="password" type={showPassword ? "text" : "password"} placeholder="Enter your password" autoComplete="current-password" required minLength={8} /><button type="button" className="password-toggle" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? "Hide password" : "Show password"}><i className={`bi ${showPassword ? "bi-eye-slash" : "bi-eye"}`} aria-hidden="true" /></button></div>

                <label className="remember-row"><input type="checkbox" name="remember" /><span>Keep me signed in</span></label>
                <button type="submit" className="sign-in-button" disabled={pending}>
                    {pending ? "Signing in…" : "Sign in"} <i className="bi bi-arrow-right" aria-hidden="true" />
                </button>
                {notice && <p className="login-notice" role="status"><i className="bi bi-info-circle" aria-hidden="true" />{notice}</p>}
                {error && <p className="field-error" role="alert">{error}</p>}
            </form>
            <p className="signup-prompt">Need an account? <Link className="text-link" to={registerUrl}>Create an account</Link></p>
        </AuthLayout>
    );
}
