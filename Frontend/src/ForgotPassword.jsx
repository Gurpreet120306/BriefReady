import { BookFlipIcon } from "./LoadingBook";
import AnimatedError from "./AnimatedError";
import { useState } from "react";
import { Link } from "react-router-dom";
import AuthLayout from "./AuthLayout";
import ResendCodeButton from "./ResendCodeButton";
import useOtpChallenge from "./useOtpChallenge";
import BirthDatePicker from "./BirthDatePicker";
import { authRequest } from "./authApi";
import { useAuth } from "./authContext";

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

export default function ForgotPassword() {
    const { setUser } = useAuth();
    const [birthDate, setBirthDate] = useState({ month: "", day: "", year: "" });
    const otp = useOtpChallenge("password-reset");
    const challenge = otp.challenge;
    const [complete, setComplete] = useState(false);
    const [pending, setPending] = useState(false);
    const [error, setError] = useState("");

    async function submit(event) {
        event.preventDefault();
        if (pending) return;

        const fields = new FormData(event.currentTarget);
        if (challenge && fields.get("password") !== fields.get("confirmation")) {
            setError("Enter the same password in both fields.");
            return;
        }

        setPending(true);
        setError("");
        try {
            if (challenge) {
                await authRequest("/password/reset/complete", {
                    challenge_id: challenge,
                    code: fields.get("code"),
                    password: fields.get("password"),
                });
                setUser(null);
                otp.clear();
                setComplete(true);
            } else {
                const birthDate = readBirthDate(fields);
                if (!birthDate) {
                    setError("Select a valid date of birth in the past.");
                    return;
                }

                const result = await authRequest("/password/reset/start", {
                    identifier: fields.get("identifier").trim(),
                    date_of_birth: birthDate,
                });
                otp.start(result.challenge_id);
            }
        } catch (requestError) {
            setError(requestError.message || "Please try again.");
        } finally {
            setPending(false);
        }
    }

    return (
        <AuthLayout title="Reset your password" heading={<>Get back to <em>BriefReady.</em></>}>
            {complete ? (
                <p role="status">Password updated. Sign in with your new password.</p>
            ) : (
                <form key={challenge || "email"} className="login-form register-form" onSubmit={submit}>
                    {error && <AnimatedError key={error} message={error} />}
                    <small className="field-hint">Fields marked with * are required.</small>
                    {challenge ? (
                        <>
                            <p className="field-hint">If your details match an account with a BriefReady password, we’ll send a code to its email. The code expires after 10 minutes.</p>
                            <label className="auth-field">
                                <span>Verification code<span className="text-link" aria-hidden="true"> *</span></span>
                                <span className="input-wrap">
                                    <input name="code" placeholder="Enter the 6-digit code" autoComplete="one-time-code" inputMode="numeric"
                                        pattern="[0-9]{6}" maxLength={6} required />
                                </span>
                            </label>
                            <label className="auth-field">
                                <span>New password<span className="text-link" aria-hidden="true"> *</span></span>
                                <span className="input-wrap">
                                    <input name="password" placeholder="At least 8 characters" type="password" autoComplete="new-password"
                                        minLength={8} maxLength={128} required />
                                </span>
                            </label>
                            <label className="auth-field">
                                <span>Confirm new password<span className="text-link" aria-hidden="true"> *</span></span>
                                <span className="input-wrap">
                                    <input name="confirmation" placeholder="Re-enter your new password" type="password" autoComplete="new-password"
                                        minLength={8} maxLength={128} required />
                                </span>
                            </label>
                        </>
                    ) : (
                        <>
                            <label className="auth-field">
                                <span>Email or username<span className="text-link" aria-hidden="true"> *</span></span>
                                <span className="input-wrap">
                                    <input name="identifier" placeholder="Email address or username" autoComplete="username" maxLength={254} required />
                                </span>
                            </label>
                            <BirthDatePicker id="reset-dob" value={birthDate} onChange={setBirthDate}
                                hint="Use the date saved in your profile." required />
                        </>
                    )}
                    <button className="sign-in-button" type="submit" disabled={pending}>
                        {pending && <BookFlipIcon />}{pending ? "Please wait…" : challenge ? "Reset password" : "Send verification code"}
                    </button>
                    {challenge && <ResendCodeButton key={challenge} challengeId={challenge}
                        path="/password/reset/resend" pending={pending} setPending={setPending} initialDeadline={otp.resendAt} onDeadlineChange={otp.rememberResend}
                        successMessage="If your details match and the request is still active, we’ll send a new code." />}
                </form>
            )}
            <p className="signup-prompt"><Link className="text-link" to="/login">Back to sign in</Link></p>
        </AuthLayout>
    );
}
