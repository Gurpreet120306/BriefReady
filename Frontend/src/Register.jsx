import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { authRequest, googleAuthUrl } from "./authApi";

export default function Register() {
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const [error, setError] = useState("");
    const [pending, setPending] = useState(false);

    const selectedRole = searchParams.get("role");
    const role = selectedRole === "developer" || selectedRole === "client"
        ? selectedRole
        : null;
    const loginUrl = role ? `/login?role=${role}` : "/login";

    async function handleSubmit(event) {
        event.preventDefault();
        setError("");

        const fields = new FormData(event.currentTarget);
        const password = fields.get("password");

        if (password !== fields.get("confirmPassword")) {
            setError("Passwords do not match.");
            return;
        }

        setPending(true);

        try {
            await authRequest("/register", {
                name: fields.get("name").trim(),
                email: fields.get("email").trim(),
                password,
                role,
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
        <main className="login-page">
            <section className="login-story" aria-label="About BriefReady">
                <Link className="brand-lockup" to="/">
                    BriefReady
                </Link>

                <div className="story-content">
                    <h1>Start your first project brief.</h1>
                    <p className="story-copy">
                        Organize client requests, clarify scope, and plan deliverables.
                    </p>
                </div>
            </section>

            <section className="login-panel">
                <div className="login-card">
                    <Link className="mobile-brand" to="/">
                        BriefReady
                    </Link>

                    {role ? (
                        <>
                            <h2>Create your {role} account</h2>

                            <a className="google-button" href={googleAuthUrl("register", role)}>
                                <i className="bi bi-google" aria-hidden="true" />
                                Continue with Google
                            </a>

                            <form
                                key={role}
                                className="login-form"
                                onSubmit={handleSubmit}
                            >
                                <label htmlFor="register-name">Full name</label>
                                <div className="input-wrap">
                                    <input
                                        id="register-name"
                                        name="name"
                                        type="text"
                                        autoComplete="name"
                                        maxLength={100}
                                        required
                                    />
                                </div>

                                <label htmlFor="register-email">Email</label>
                                <div className="input-wrap">
                                    <input
                                        id="register-email"
                                        name="email"
                                        type="email"
                                        autoComplete="email"
                                        maxLength={254}
                                        required
                                    />
                                </div>

                                <label htmlFor="register-password">Password</label>
                                <div className="input-wrap">
                                    <input
                                        id="register-password"
                                        name="password"
                                        type="password"
                                        autoComplete="new-password"
                                        placeholder="At least 8 characters"
                                        minLength={8}
                                        maxLength={128}
                                        required
                                    />
                                </div>

                                <label htmlFor="register-confirm-password">
                                    Confirm password
                                </label>
                                <div className="input-wrap">
                                    <input
                                        id="register-confirm-password"
                                        name="confirmPassword"
                                        type="password"
                                        autoComplete="new-password"
                                        minLength={8}
                                        maxLength={128}
                                        required
                                    />
                                </div>

                                <button
                                    className="sign-in-button"
                                    type="submit"
                                    disabled={pending}
                                >
                                    {pending ? "Creating account…" : "Create account"}
                                </button>

                                {error && (
                                    <p className="login-notice" role="alert">
                                        {error}
                                    </p>
                                )}
                            </form>
                        </>
                    ) : (
                        <>
                            <h2>Choose how you’ll use BriefReady</h2>
                            <div className="d-flex flex-wrap gap-3">
                                <Link to="/register?role=developer">
                                    Join as a developer
                                </Link>
                                <Link to="/register?role=client">
                                    Join as a client
                                </Link>
                            </div>
                        </>
                    )}

                    <p className="signup-prompt">
                        Already have an account? <Link to={loginUrl}>Sign in</Link>
                    </p>
                </div>
            </section>
        </main>
    );
}