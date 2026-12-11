import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import AuthLayout from "./AuthLayout";
import { authRequest } from "./authApi";

export default function Register() {
    const navigate = useNavigate();
    const [showPasswords, setShowPasswords] = useState(false);
    const [passwordError, setPasswordError] = useState("");
    const [notice, setNotice] = useState("");
    const [pending, setPending] = useState(false);
    const passwordType = showPasswords ? "text" : "password";

    async function handleSubmit(event) {
        event.preventDefault();
        setPasswordError("");
        setNotice("");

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
                role: details.get("role"),
            });

            navigate("/login", {
                replace: true,
                state: { message: "Account created. Sign in to continue." },
            });
        } catch (error) {
            setNotice(error.message || "Unable to create your account. Try again.");
        } finally {
            setPending(false);
        }
    }

    return (
        <AuthLayout
            heading={<>Give your first brief <em>a home.</em></>}
            title="Create an account"
            intro="Registration preview"
        >
            <form className="login-form register-form" onSubmit={handleSubmit} onChange={() => setNotice("")}>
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
                <div className="auth-field">
                    <label htmlFor="register-role">I&rsquo;m joining as a</label>
                    <select id="register-role" name="role" className="form-select" defaultValue="" required>
                        <option value="" disabled>Choose your role</option>
                        <option value="client">Client</option>
                        <option value="developer">Developer</option>
                    </select>
                </div>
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
                {notice && <p className="field-error" role="alert">{notice}</p>}
            </form>
            <p className="signup-prompt">Already have an account? <Link className="text-link" to="/login">Sign in</Link></p>
        </AuthLayout>
    );
}
