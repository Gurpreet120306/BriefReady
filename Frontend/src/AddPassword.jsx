import { BookFlipIcon } from "./LoadingBook";
import AnimatedError from "./AnimatedError";
import { useState } from "react";
import { Link } from "react-router-dom";
import AuthLayout from "./AuthLayout";
import ResendCodeButton from "./ResendCodeButton";
import useOtpChallenge from "./useOtpChallenge";
import { authRequest } from "./authApi";
import { useAuth } from "./authContext";

function RequiredMark() {
    return <span className="text-link" aria-hidden="true"> *</span>;
}

export function PasswordSetupForm({ inDialog = false, mode = "setup", onReveal }) {
    const { user, setUser } = useAuth();
    const changing = mode === "change";
    const revealing = mode === "reveal";
    const allowed = revealing ? user.demo_password_reveal : changing ? user.has_password : user.can_add_password;
    const [showPassword, setShowPassword] = useState(false);
    const otp = useOtpChallenge(user?.id ? `password-${mode}:${user.id}` : null);
    const challenge = otp.challenge;
    const [pending, setPending] = useState(false);
    const [error, setError] = useState("");
    const [codeError, setCodeError] = useState("");
    const [confirmationError, setConfirmationError] = useState("");
    const [complete, setComplete] = useState(false);

    async function submit(event) {
        event.preventDefault();
        if (pending) return;

        const form = event.currentTarget;
        const fields = new FormData(form);
        setError("");
        setCodeError("");
        setConfirmationError("");
        if (challenge && fields.get("password") !== fields.get("confirmation")) {
            setConfirmationError("Enter the same password in both fields.");
            form.elements.namedItem("confirmation")?.focus();
            return;
        }
        setPending(true);
        try {
            if (!challenge) {
                const result = await authRequest(`/password/${mode}/start`, {});
                otp.start(result.challenge_id);
            } else {
                const profile = await authRequest(`/password/${mode}/complete`, {
                    challenge_id: challenge,
                    code: fields.get("code"),
                    password: fields.get("password"),
                });
                otp.clear();
                if (revealing) onReveal(profile.password);
                else {
                    setUser(profile);
                    setComplete(true);
                }
            }
        } catch (requestError) {
            if (challenge && /code.*(?:invalid|expired|incorrect)|(?:invalid|expired|incorrect).*code/i.test(requestError.message)) {
                setCodeError(requestError.message);
            } else {
                setError(requestError.message || "Please try again.");
            }
        } finally {
            setPending(false);
        }
    }

    return (
        <>
            {complete || !allowed ? (
                <>
                    <p role="status">
                        {complete
                            ? changing ? "Password changed." : "Password added. You can now sign in with Google or your email and BriefReady password."
                            : "Password management is unavailable for this account."}
                    </p>
                    {!inDialog && <Link className="text-link" to="/profile">Back to profile</Link>}
                </>
            ) : (
                <form className="login-form register-form" onSubmit={submit}>
                    {error && <AnimatedError key={error} message={error} />}
                    {challenge && (
                        <>
                            <small className="field-hint">Fields marked with * are required.</small>
                            <label className="auth-field">
                                <span>Email verification code<RequiredMark /></span>
                                <span className="input-wrap">
                                    <input name="code" autoComplete="one-time-code" inputMode="numeric"
                                        pattern="[0-9]{6}" maxLength={6} placeholder="Enter the 6-digit code" required
                                        aria-invalid={codeError ? true : undefined} aria-describedby={codeError ? "password-code-error" : undefined}
                                        onChange={() => setCodeError("")} />
                                </span>
                                {codeError && <small id="password-code-error" className="field-error" role="alert">{codeError}</small>}
                            </label>
                            {!revealing && <>
                            <div className="auth-field">
                                <label htmlFor="setup-new-password">New BriefReady password<RequiredMark /></label>
                                <span className="input-wrap">
                                    <input id="setup-new-password" name="password" type={showPassword ? "text" : "password"} autoComplete="new-password"
                                        placeholder="At least 8 characters" minLength={8} maxLength={128} required
                                        onChange={() => setConfirmationError("")} />
                                    <button type="button" className="password-toggle"
                                        aria-label={showPassword ? "Hide new password" : "Show new password"}
                                        onClick={() => setShowPassword((visible) => !visible)}>
                                        <i className={showPassword ? "bi bi-eye-slash" : "bi bi-eye"} aria-hidden="true" />
                                    </button>
                                </span>
                            </div>
                            <label className="auth-field">
                                <span>Confirm password<RequiredMark /></span>
                                <span className="input-wrap">
                                    <input name="confirmation" type="password" autoComplete="new-password"
                                        placeholder="Re-enter your password" minLength={8} maxLength={128} required
                                        aria-invalid={confirmationError ? true : undefined}
                                        aria-describedby={confirmationError ? "password-confirmation-error" : undefined}
                                        onChange={() => setConfirmationError("")} />
                                </span>
                                {confirmationError && <small id="password-confirmation-error" className="field-error" role="alert">{confirmationError}</small>}
                            </label>
                            </>}
                        </>
                    )}
                    <button className="sign-in-button" type="submit" disabled={pending}>
                        {pending && <BookFlipIcon />}{pending ? "Please wait…" : challenge ? (revealing ? "Verify and reveal" : "Save password") : "Send verification code"}
                    </button>
                    {challenge && <small className="field-hint">The code expires in 10 minutes.</small>}
                    {challenge && (mode === "setup" || changing || revealing) && <ResendCodeButton key={challenge} challengeId={challenge}
                        path={`/password/${mode}/resend`} pending={pending} setPending={setPending} initialDeadline={otp.resendAt} onDeadlineChange={otp.rememberResend}
                        successMessage="A new code was sent. Use the latest email." />}
                </form>
            )}
        </>
    );
}

export default function AddPassword() {
    const { user } = useAuth();
    return (
        <AuthLayout
            title="Add a BriefReady password"
            heading={<>Manage how you <em>sign in.</em></>}
            intro={user.can_add_password ? `We’ll verify your email at ${user.email}.` : undefined}
        >
            <PasswordSetupForm />
        </AuthLayout>
    );
}
