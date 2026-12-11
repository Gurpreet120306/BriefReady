import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { authRequest } from "./authApi";

export default function Register() {
    const navigate = useNavigate();
    const [notice, setNotice] = useState("");
    const [pending, setPending] = useState(false);

    async function handleSubmit(event) {
        event.preventDefault();
        setNotice("");

        const fields = new FormData(event.currentTarget);
        const password = fields.get("password");

        if (password !== fields.get("confirmPassword")) {
            setNotice("Passwords do not match.");
            return;
        }

        setPending(true);

        try {
            await authRequest("/register", {
                name: fields.get("name").trim(),
                email: fields.get("email").trim(),
                password,
                role: fields.get("role"),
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
        <main className="login-page">
            <section className="login-story">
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
                    <h2>Create your account</h2>

                    <form className="login-form" onSubmit={handleSubmit}>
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

                        <label htmlFor="register-role">I’m joining as a</label>
                        <select
                            id="register-role"
                            name="role"
                            className="form-select"
                            defaultValue=""
                            required
                        >
                            <option value="" disabled>Choose your role</option>
                            <option value="client">Client</option>
                            <option value="developer">Developer</option>
                        </select>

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

                        {notice && (
                            <p className="login-notice" role="alert">{notice}</p>
                        )}
                    </form>

                    <p className="signup-prompt">
                        Already have an account? <Link to="/login">Sign in</Link>
                    </p>
                </div>
            </section>
        </main>
    );
}