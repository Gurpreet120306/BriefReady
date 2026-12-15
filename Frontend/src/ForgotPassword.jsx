import { useState } from "react";
import { Link } from "react-router-dom";
import AuthLayout from "./AuthLayout";
import { authRequest } from "./authApi";
import { useAuth } from "./authContext";

export default function ForgotPassword() {
    const { setUser } = useAuth();
    const [challenge, setChallenge] = useState("");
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
                setComplete(true);
            } else {
                const result = await authRequest("/password/reset/start", {
                    identifier: fields.get("identifier").trim(),
                    date_of_birth: fields.get("date_of_birth"),
                });
                setChallenge(result.challenge_id);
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
                    {challenge ? (
                        <>
                            <p className="field-hint">If your details match an account with a BriefReady password, we’ll send a code to its email. The code expires after 10 minutes.</p>
                            <label className="auth-field">
                                Verification code
                                <span className="input-wrap">
                                    <input name="code" autoComplete="one-time-code" inputMode="numeric"
                                        pattern="[0-9]{6}" maxLength={6} required />
                                </span>
                            </label>
                            <label className="auth-field">
                                New password
                                <span className="input-wrap">
                                    <input name="password" type="password" autoComplete="new-password"
                                        minLength={8} maxLength={128} required />
                                </span>
                            </label>
                            <label className="auth-field">
                                Confirm new password
                                <span className="input-wrap">
                                    <input name="confirmation" type="password" autoComplete="new-password"
                                        minLength={8} maxLength={128} required />
                                </span>
                            </label>
                        </>
                    ) : (
                        <>
                            <label className="auth-field">
                                Email or username
                                <span className="input-wrap">
                                    <input name="identifier" autoComplete="username" maxLength={254} required />
                                </span>
                            </label>
                            <label className="auth-field">
                                Date of birth
                                <span className="input-wrap">
                                    <input name="date_of_birth" type="date" autoComplete="bday" required />
                                </span>
                            </label>
                        </>
                    )}
                    <button className="sign-in-button" type="submit" disabled={pending}>
                        {pending ? "Please wait…" : challenge ? "Reset password" : "Send verification code"}
                    </button>
                    {error && <p className="field-error" role="alert">{error}</p>}
                </form>
            )}
            <p className="signup-prompt"><Link className="text-link" to="/login">Back to sign in</Link></p>
        </AuthLayout>
    );
}
