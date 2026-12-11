import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import AuthLayout from "./AuthLayout";
import { authRequest, googleAuthUrl } from "./authApi";

export default function Register() {
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const [showPasswords, setShowPasswords] = useState(false);
    const [passwordError, setPasswordError] = useState("");
    const [error, setError] = useState("");
    const [pending, setPending] = useState(false);
    const passwordType = showPasswords ? "text" : "password";

    const selectedRole = searchParams.get("role");
    const role = selectedRole === "developer" || selectedRole === "client"
        ? selectedRole
        : null;
    const loginUrl = role ? `/login?role=${role}` : "/login";

    async function handleSubmit(event) {
        event.preventDefault();
        setPasswordError("");
        setError("");

        const form = event.currentTarget;
        const details = new FormData(form);
        const password = details.get("password");

        if (password !== details.get("confirmPassword")) {
            setPasswordError("Enter the same password in both fields.");
            form.elements.confirmPassword.focus();
            return;
        }

        setPending(true);

        try {
            await authRequest("/register", {
                name: details.get("name").trim(),
                email: details.get("email").trim(),
                password,
                role: role || details.get("role"),
            });

            navigate(loginUrl, {
                replace: true,
                state: { message: "Account created. Sign in to continue." },
            });
        } catch (registrationError) {
            setError(
                registrationError.message || "Unable to create your account. Try again."
            );
        } finally {
            setPending(false);
        }
    }

    return (
        <AuthLayout
            heading={<>Give your first brief <em>a home.</em></>}
            title={role ? `Create your ${role} account` : "Create an account"}
            intro="Use your work email to get started."
        >
            {role && (
                <a className="google-button mb-2" href={googleAuthUrl("register", role)}>
                    <svg viewBox="0 0 20 20" aria-hidden="true"><path fill="#4285F4" d="M19.6 10.23c0-.68-.06-1.36-.18-2.02H10v3.82h5.38a4.6 4.6 0 0 1-2 3v2.48h3.23c1.9-1.75 3-4.34 3-7.28Z"/><path fill="#34A853" d="M10 20c2.7 0 4.98-.9 6.64-2.49l-3.23-2.48c-.9.6-2.04.96-3.41.96-2.62 0-4.85-1.77-5.65-4.15H1.02v2.56A10 10 0 0 0 10 20Z"/><path fill="#FBBC05" d="M4.35 11.84a6 6 0 0 1 0-3.68V5.6H1.02a10 10 0 0 0 0 8.8l3.33-2.56Z"/><path fill="#EA4335" d="M10 4.01c1.47 0 2.79.5 3.83 1.52l2.87-2.87C14.97 1.02 12.7 0 10 0a10 10 0 0 0-8.98 5.6l3.33 2.56C5.15 5.78 7.38 4.01 10 4.01Z"/></svg>
                    Continue with Google
                </a>
            )}
            <form className="login-form register-form" onSubmit={handleSubmit} onChange={() => setError("")}>
                <div className="auth-field">
                    <label htmlFor="register-name">Full name</label>
                    <div className="input-wrap">
                        <i className="bi bi-person" aria-hidden="true" />
                        <input id="register-name" name="name" autoComplete="name" placeholder="Your name" pattern=".*\S.*" required />
                    </div>
                </div>
                <div className="auth-field">
                    <label htmlFor="register-email">Work email</label>
                    <div className="input-wrap">
                        <i className="bi bi-envelope" aria-hidden="true" />
                        <input id="register-email" name="email" type="email" autoComplete="email" placeholder="you@company.com" required />
                    </div>
                </div>
                {!role && (
                    <div className="auth-field">
                        <label htmlFor="register-role">I&rsquo;m joining as a</label>
                        <select id="register-role" name="role" className="form-select" defaultValue="" required>
                            <option value="" disabled>Choose your role</option>
                            <option value="client">Client</option>
                            <option value="developer">Developer</option>
                        </select>
                    </div>
                )}
                <div className="auth-field">
                    <label htmlFor="register-password">Password</label>
                    <div className="input-wrap">
                        <i className="bi bi-lock" aria-hidden="true" />
                        <input id="register-password" name="password" type={passwordType} autoComplete="new-password" aria-describedby="register-password-hint" onChange={() => setPasswordError("")} minLength={8} required />
                        <button type="button" className="password-toggle" aria-label={showPasswords ? "Hide passwords" : "Show passwords"} aria-controls="register-password register-confirm" onClick={() => setShowPasswords(!showPasswords)}>
                            <i className={`bi ${showPasswords ? "bi-eye-slash" : "bi-eye"}`} aria-hidden="true" />
                        </button>
                    </div>
                    <small id="register-password-hint" className="field-hint">Use at least 8 characters.</small>
                </div>
                <div className="auth-field">
                    <label htmlFor="register-confirm">Confirm password</label>
                    <div className="input-wrap">
                        <i className="bi bi-lock" aria-hidden="true" />
                        <input id="register-confirm" name="confirmPassword" type={passwordType} autoComplete="new-password" aria-invalid={Boolean(passwordError)} aria-describedby={passwordError ? "register-password-error" : undefined} onChange={() => setPasswordError("")} required />
                    </div>
                    {passwordError && <p id="register-password-error" className="field-error" role="alert">{passwordError}</p>}
                </div>
                <button type="submit" className="sign-in-button" disabled={pending}>
                    {pending ? "Creating account…" : "Create account"} <i className="bi bi-arrow-right" aria-hidden="true" />
                </button>
                {error && <p className="field-error" role="alert">{error}</p>}
            </form>
            <p className="signup-prompt">Already have an account? <Link className="text-link" to={loginUrl}>Sign in</Link></p>
        </AuthLayout>
    );
}
