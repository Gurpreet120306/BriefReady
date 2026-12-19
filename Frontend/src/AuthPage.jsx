import { BookFlipIcon } from "./LoadingBook";
import AnimatedError from "./AnimatedError";
import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import AuthLayout from "./AuthLayout";
import ResendCodeButton from "./ResendCodeButton";
import useOtpChallenge from "./useOtpChallenge";
import BirthDatePicker from "./BirthDatePicker";
import { authRequest, facebookAuthUrl, githubAuthUrl, googleAuthUrl, xAuthUrl } from "./authApi";
import { useAuth } from "./authContext";
import { pendingInvitation, rememberInvitation } from "./invitationResume";

const roles = [
    { value: "client", label: "Client", description: "Post projects and hire developers" },
    { value: "developer", label: "Developer", description: "Find work and send quotes" },
];

const providers = [
    { id: "google", icon: "google", label: "Google" },
    { id: "facebook", icon: "facebook", label: "Facebook" },
    { id: "twitter", icon: "twitter-x", label: "X" },
    { id: "github", icon: "github", label: "GitHub" },
];

// Enable additional providers here once their FastAPI routes are configured.
const providerLinks = {
    google: googleAuthUrl,
    facebook: facebookAuthUrl,
    github: githubAuthUrl,
    twitter: xAuthUrl,
};

function RequiredMark() {
    return <span className="text-link" aria-hidden="true"> *</span>;
}

function Field({ label, name, ...inputProps }) {
    return (
        <label className="auth-field">
            <span>{label}<RequiredMark /></span>
            <span className="input-wrap">
                <input name={name} required {...inputProps} />
            </span>
        </label>
    );
}

function readBirthDate(fields) {
    const year = Number(fields.get("birth_year"));
    const month = Number(fields.get("birth_month"));
    const day = Number(fields.get("birth_day"));
    const date = new Date(year, month - 1, day);
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    if (date.getFullYear() !== year || date.getMonth() !== month - 1
        || date.getDate() !== day || date >= today) {
        return "";
    }

    return [year, month, day].map((part) => String(part).padStart(2, "0")).join("-");
}

export default function AuthPage({ mode }) {
    const signup = mode === "register";
    const navigate = useNavigate();
    const { state } = useLocation();
    const { setUser } = useAuth();

    const [role, setRole] = useState("");
    const [birthDate, setBirthDate] = useState({ month: "", day: "", year: "" });
    const otp = useOtpChallenge(signup ? "signup" : null);
    const challengeId = otp.challenge;
    const email = otp.email;
    const [showPassword, setShowPassword] = useState(false);
    const [pending, setPending] = useState(false);
    const [error, setError] = useState("");

    const verifying = Boolean(challengeId);
    const returnTo = state?.returnTo || pendingInvitation();

    function finishSignIn(startTour = false) {
        const safePath = typeof returnTo === "string" && /^\/(?!\/)[^\\]*$/.test(returnTo)
            && !Array.from(returnTo).some((character) => character.charCodeAt(0) <= 32);
        const target = safePath ? returnTo : "/";
        pendingInvitation(true);
        navigate(target, { replace: true, state: startTour && target === "/" ? { startNewAccountTour: true } : null });
    }

    function renderProvider({ id, icon, label }) {
        const buildLink = providerLinks[id];
        const accessibleName = `Continue with ${label}`;
        const className = id === "google"
            ? "google-button auth-provider-google"
            : "google-button auth-provider-icon";
        const content = (
            <>
                <i className={`bi bi-${icon}`} aria-hidden="true" />
                {id === "google" && <span>{accessibleName}</span>}
            </>
        );

        return buildLink && (!signup || role) ? (
            <a key={id} className={className} href={buildLink(mode, role)} onClick={() => rememberInvitation(returnTo)}
                aria-label={accessibleName} title={accessibleName}>
                {content}
            </a>
        ) : (
            <button key={id} type="button" className={className} disabled
                aria-label={accessibleName} title={accessibleName}>
                {content}
            </button>
        );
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
                otp.clear();
                finishSignIn(true);
                return;
            }

            if (signup) {
                const firstName = fields.get("first_name").trim();
                const lastName = fields.get("last_name").trim();
                const username = fields.get("username").trim();
                const dateOfBirth = readBirthDate(fields);
                if (!firstName || !lastName) {
                    setError(!firstName ? "Enter your first name." : "Enter your last name.");
                    return;
                }
                if (!/^[A-Za-z0-9_]{3,30}$/.test(username)) {
                    setError("Use 3 to 30 letters, numbers, or underscores for your username.");
                    return;
                }
                if (!dateOfBirth) {
                    setError("Select a valid date of birth in the past.");
                    return;
                }

                const address = fields.get("email").trim();
                const result = await authRequest("/register", {
                    first_name: firstName,
                    last_name: lastName,
                    username,
                    date_of_birth: dateOfBirth,
                    email: address,
                    password: fields.get("password"),
                    role: fields.get("role"),
                });

                if (!result?.challenge_id) {
                    throw new Error("Email verification is unavailable. Please try again later.");
                }

                otp.start(result.challenge_id, address);
                return;
            }

            const user = await authRequest("/login", {
                email: fields.get("email").trim(),
                password: fields.get("password"),
                remember: fields.has("remember"),
            });

            setUser(user);
            finishSignIn();
        } catch (requestError) {
            setError(requestError.message || "Please try again.");
        } finally {
            setPending(false);
        }
    }

    async function signInAsGuest() {
        if (pending) return;
        setPending(true);
        setError("");

        try {
            const guest = await authRequest("/guest", {});
            setUser(guest);
            navigate("/dashboard?new=brief", { replace: true });
        } catch (requestError) {
            setError(requestError.message || "Could not start a guest session. Please try again.");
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
                {error && <AnimatedError key={error} message={error} />}
                {!signup && state?.accountAction === "delete" &&
                    <p role="status">Your account was deleted.</p>}
                <small className="field-hint">Fields marked with * are required.</small>
                {verifying ? (
                    <Field
                        label="Verification code"
                        name="code"
                        placeholder="Enter the 6-digit code"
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
                                    <Field label="First name" name="first_name" placeholder="e.g. Maya" autoComplete="given-name" maxLength={50} />
                                    <Field label="Last name" name="last_name" placeholder="e.g. Singh" autoComplete="family-name" maxLength={50} />
                                </div>
                                <Field label="Username" name="username" placeholder="e.g. maya_singh" autoComplete="username"
                                    minLength={3} maxLength={30} aria-describedby="signup-username-hint" />
                                <small className="field-hint" id="signup-username-hint">Use 3 to 30 letters, numbers, or underscores.</small>
                                <BirthDatePicker id="signup-dob" value={birthDate} onChange={setBirthDate}
                                    hint="You’ll use this date if you need to reset your password." required />
                            </>
                        )}

                        <Field
                            label={signup ? "Email" : "Email or username"}
                            name="email"
                            placeholder={signup ? "e.g. maya@example.com" : "Email address or username"}
                            type={signup ? "email" : "text"}
                            autoComplete={signup ? "email" : "username"}
                            maxLength={254}
                        />

                        <div className="auth-field">
                            <label htmlFor="auth-password">Password<RequiredMark /></label>
                            <div className="input-wrap">
                                <input
                                    id="auth-password"
                                    name="password"
                                    placeholder={signup ? "At least 8 characters" : "Enter your password"}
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
                                <legend>Choose your role<RequiredMark /></legend>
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
                                <Link className="text-link" to="/forgot-password">Forgot password?</Link>
                                <label className="remember-row">
                                    <input type="checkbox" name="remember" />
                                    <span>Keep me signed in</span>
                                </label>
                            </>
                        )}
                    </>
                )}

                <button className="sign-in-button" type="submit" disabled={pending}>
                    {pending && <BookFlipIcon />}{pending ? "Please wait…" : verifying ? "Verify email" : signup ? "Sign up" : "Sign in"}
                </button>

                {!signup && !verifying && (
                    <button id="try-as-guest" className="google-button" type="button" disabled={pending} onClick={signInAsGuest}>
                        <i className="bi bi-person" aria-hidden="true" />
                        Try as guest
                    </button>
                )}

                {signup && !verifying && (
                    <small className="field-hint">Next, verify your email with a one-time code.</small>
                )}
                {verifying && <ResendCodeButton key={challengeId} challengeId={challengeId}
                    path="/register/resend" pending={pending} setPending={setPending}
                    initialDeadline={otp.resendAt} onDeadlineChange={otp.rememberResend}
                    successMessage="A new code was sent. Use the latest email." />}
            </form>

            {!verifying && (
                <>
                    <div className="form-divider"><span />or continue with<span /></div>
                    <div className="auth-providers">
                        {renderProvider(providers[0])}
                        <div className="auth-provider-row">
                            {providers.slice(1).map(renderProvider)}
                        </div>
                    </div>

                    {signup && !role && (
                        <small className="field-hint">Choose your role before signing up with a provider.</small>
                    )}

                    <p className="signup-prompt">
                        {signup ? "Already have an account? " : "New to BriefReady? "}
                        <Link className="text-link" to={signup ? "/login" : "/register"} state={{ returnTo }}>
                            {signup ? "Sign in" : "Sign up"}
                        </Link>
                    </p>
                </>
            )}
        </AuthLayout>
    );
}
