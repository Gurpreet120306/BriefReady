import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import AuthLayout from "./AuthLayout";
import { authRequest, googleAuthUrl } from "./authApi";
import { useAuth } from "./authContext";

const roles = [
    { value: "client", label: "Client", description: "Post projects and hire developers" },
    { value: "developer", label: "Developer", description: "Find work and send quotes" },
];

const providers = [
    { id: "google", label: "Google" },
    { id: "github", label: "GitHub" },
    { id: "twitter", label: "X" },
    { id: "facebook", label: "Facebook" },
];

// Enable additional providers here once their FastAPI routes are configured.
const providerLinks = {
    google: googleAuthUrl,
};

function Field({ label, name, ...inputProps }) {
    return (
        <label className="auth-field">
            {label}
            <span className="input-wrap">
                <input name={name} required {...inputProps} />
            </span>
        </label>
    );
}

export default function AuthPage({ mode }) {
    const signup = mode === "register";
    const navigate = useNavigate();
    const { setUser } = useAuth();

    const [role, setRole] = useState("");
    const [email, setEmail] = useState("");
    const [challengeId, setChallengeId] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const [pending, setPending] = useState(false);
    const [error, setError] = useState("");

    const verifying = Boolean(challengeId);

    async function continueAsGuest() {
        if (pending) return;
        setPending(true);
        setError("");

        try {
            const profile = await authRequest("/guest", {});
            setUser(profile);
            navigate("/", { replace: true });
        } catch (requestError) {
            setError(requestError.message || "Unable to start a guest session.");
        } finally {
            setPending(false);
        }
    }

    async function submit(event) {
        event.preventDefault();
        if (pending) return;

        const fields = new FormData(event.currentTarget);
        setPending(true);
        setError("");

        try {
            if (verifying) {
                const user = await authRequest("/verify-email", {
                    challenge_id: challengeId,
                    code: fields.get("code"),
                });

                setUser(user);
                navigate("/", { replace: true, state: { startNewAccountTour: true } });
                return;
            }

            if (signup) {
                const address = fields.get("email").trim();
                const result = await authRequest("/register", {
                    first_name: fields.get("first_name").trim(),
                    last_name: fields.get("last_name").trim(),
                    username: fields.get("username").trim(),
                    email: address,
                    password: fields.get("password"),
                    role,
                });

                if (!result?.challenge_id) {
                    throw new Error("Email verification is unavailable. Please try again later.");
                }

                setEmail(address);
                setChallengeId(result.challenge_id);
                return;
            }

            const user = await authRequest("/login", {
                email: fields.get("email").trim(),
                password: fields.get("password"),
                remember: fields.has("remember"),
            });

            setUser(user);
            navigate("/", { replace: true });
        } catch (requestError) {
            setError(requestError.message || "Please try again.");
        } finally {
            setPending(false);
        }
    }

    const title = verifying
        ? "Verify your email"
        : signup ? "Create your account" : "Sign in to BriefReady";

    return (
        <AuthLayout
            heading={<>Bring your next project <em>to life.</em></>}
            title={title}
            intro={verifying ? `Enter the six-digit code sent to ${email}.` : undefined}
        >
            <form className="login-form register-form" onSubmit={submit}>
                {verifying ? (
                    <Field
                        label="Verification code"
                        name="code"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        pattern="[0-9]{6}"
                        maxLength={6}
                    />
                ) : (
                    <>
                        {signup && (
                            <>
                                <div className="auth-name-row">
                                    <Field label="First name" name="first_name" autoComplete="given-name" maxLength={50} />
                                    <Field label="Last name" name="last_name" autoComplete="family-name" maxLength={50} />
                                </div>
                                <Field label="Username" name="username" autoComplete="username" minLength={3} maxLength={30} />
                            </>
                        )}

                        <Field
                            label={signup ? "Email" : "Email or username"}
                            name="email"
                            type={signup ? "email" : "text"}
                            autoComplete={signup ? "email" : "username"}
                            maxLength={254}
                        />

                        <div className="auth-field">
                            <label htmlFor="auth-password">Password</label>
                            <div className="input-wrap">
                                <input
                                    id="auth-password"
                                    name="password"
                                    type={showPassword ? "text" : "password"}
                                    autoComplete={signup ? "new-password" : "current-password"}
                                    minLength={signup ? 8 : undefined}
                                    maxLength={128}
                                    required
                                />
                                <button
                                    type="button"
                                    className="password-toggle"
                                    aria-controls="auth-password"
                                    aria-label={showPassword ? "Hide password" : "Show password"}
                                    onClick={() => setShowPassword((visible) => !visible)}
                                >
                                    <i className={`bi ${showPassword ? "bi-eye-slash" : "bi-eye"}`} aria-hidden="true" />
                                </button>
                            </div>
                        </div>

                        {signup ? (
                            <fieldset className="auth-role-picker">
                                <legend>Choose your role</legend>
                                <div className="auth-role-cards">
                                    {roles.map(({ value, label, description }) => (
                                        <label key={value} className="auth-role-card">
                                            <input
                                                type="radio"
                                                name="role"
                                                value={value}
                                                checked={role === value}
                                                onChange={() => setRole(value)}
                                                required
                                            />
                                            <span>
                                                <strong>{label}</strong>
                                                <small>{description}</small>
                                            </span>
                                        </label>
                                    ))}
                                </div>
                                <small className="field-hint">Your role is permanent.</small>
                            </fieldset>
                        ) : (
                            <>
                                <label className="remember-row">
                                    <input type="checkbox" name="remember" />
                                    <span>Keep me signed in</span>
                                </label>
                                <Link className="text-link" to="/forgot-password">Forgot password?</Link>
                            </>
                        )}
                    </>
                )}

                <button className="sign-in-button" type="submit" disabled={pending}>
                    {pending ? "Please wait…" : verifying ? "Verify email" : signup ? "Sign up" : "Sign in"}
                </button>

                {signup && !verifying && (
                    <small className="field-hint">Next, verify your email with a one-time code.</small>
                )}
                {error && <p className="field-error" role="alert">{error}</p>}
            </form>

            {!verifying && (
                <>
                    <div className="form-divider"><span />or continue with<span /></div>
                    <div className="auth-providers">
                        {providers.map(({ id, label }) => {
                            const buildLink = providerLinks[id];

                            return buildLink && (!signup || role) ? (
                                <a key={id} className="google-button" href={buildLink(mode, role)}>
                                    {label}
                                </a>
                            ) : (
                                <button key={id} type="button" className="google-button" disabled>
                                    {label}
                                </button>
                            );
                        })}
                    </div>

                    {signup && !role && (
                        <small className="field-hint">Choose your role before signing up with a provider.</small>
                    )}

                    <button className="google-button auth-guest" type="button"
                        onClick={continueAsGuest} disabled={pending}>
                        Continue as guest
                    </button>

                    <p className="signup-prompt">
                        {signup ? "Already have an account? " : "New to BriefReady? "}
                        <Link className="text-link" to={signup ? "/login" : "/register"}>
                            {signup ? "Sign in" : "Sign up"}
                        </Link>
                    </p>
                </>
            )}
        </AuthLayout>
    );
}