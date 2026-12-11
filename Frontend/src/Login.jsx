import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { authRequest } from "./authApi";

function BrandMark() {
    return (
        <span className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 40 40" fill="none">
                <rect x="1" y="1" width="38" height="38" rx="13" fill="currentColor" />
                <path
                    d="M12 11.5h10.2a6.2 6.2 0 0 1 3.7 11.2 5.2 5.2 0 0 1-2.4 9.8H12V11.5Z"
                    fill="#fff"
                />
                <path
                    d="M17 16.5v11h5.8a2.1 2.1 0 0 0 0-4.2h-3.1v-4h2.5a1.5 1.5 0 0 0 0-2.9H17Z"
                    fill="currentColor"
                />
            </svg>
        </span>
    );
}

export default function Login() {
    const navigate = useNavigate();
    const { state } = useLocation();
    const [showPassword, setShowPassword] = useState(false);
    const [notice, setNotice] = useState(state?.message || "");
    const [error, setError] = useState("");
    const [pending, setPending] = useState(false);

    async function handleSubmit(event) {
        event.preventDefault();
        setNotice("");
        setError("");

        const fields = new FormData(event.currentTarget);

        setPending(true);

        try {
            const user = await authRequest("/login", {
                email: fields.get("email").trim(),
                password: fields.get("password"),
                remember: fields.has("remember"),
            });

            navigate(user.role === "client" ? "/create" : "/dashboard", {
                replace: true,
            });
        } catch (signInError) {
            setError(signInError.message || "Unable to sign in. Try again.");
        } finally {
            setPending(false);
        }
    }

    return (
        <main className="login-page">
            <section className="login-story" aria-label="About BriefReady">
                <Link className="brand-lockup" to="/" aria-label="BriefReady home">
                    <BrandMark />
                    <span>BriefReady</span>
                </Link>

                <div className="story-content">
                    <h1>
                        Turn big ideas<br />into <em>clear plans.</em>
                    </h1>
                    <p className="story-copy">
                        Organize project requests, review deliverables, and resolve
                        open decisions in your workspace.
                    </p>
                </div>
            </section>

            <section className="login-panel">
                <div className="login-card">
                    <Link className="mobile-brand" to="/">
                        <BrandMark />
                        <span>BriefReady</span>
                    </Link>

                    <h2>Sign in to your workspace</h2>

                    {notice && (
                        <p className="login-notice" role="status">{notice}</p>
                    )}

                    <form className="login-form" onSubmit={handleSubmit}>
                        <label htmlFor="login-email">Email</label>
                        <div className="input-wrap">
                            <i className="bi bi-envelope" aria-hidden="true" />
                            <input
                                id="login-email"
                                name="email"
                                type="email"
                                autoComplete="username"
                                placeholder="you@example.com"
                                maxLength={254}
                                required
                            />
                        </div>

                        <label htmlFor="login-password">Password</label>
                        <div className="input-wrap">
                            <i className="bi bi-lock" aria-hidden="true" />
                            <input
                                id="login-password"
                                name="password"
                                type={showPassword ? "text" : "password"}
                                autoComplete="current-password"
                                placeholder="Enter your password"
                                maxLength={128}
                                required
                            />
                            <button
                                className="password-toggle"
                                type="button"
                                onClick={() => setShowPassword((visible) => !visible)}
                                aria-label={showPassword ? "Hide password" : "Show password"}
                            >
                                <i
                                    className={`bi ${showPassword ? "bi-eye-slash" : "bi-eye"}`}
                                    aria-hidden="true"
                                />
                            </button>
                        </div>

                        <label className="remember-row">
                            <input type="checkbox" name="remember" />
                            <span className="custom-check" aria-hidden="true">
                                <i className="bi bi-check2" />
                            </span>
                            <span>Keep me signed in</span>
                        </label>

                        <button
                            className="sign-in-button"
                            type="submit"
                            disabled={pending}
                        >
                            {pending ? "Signing in…" : "Sign in"}
                        </button>

                        {error && (
                            <p className="login-notice" role="alert">{error}</p>
                        )}
                    </form>

                    <p className="signup-prompt">
                        Need an account? <Link to="/register">Create an account</Link>
                    </p>
                </div>

                <div className="panel-footer">
                    <span>© 2026 BriefReady</span>
                    <a href="mailto:support@briefready.app">Help &amp; support</a>
                </div>
            </section>
        </main>
    );
}