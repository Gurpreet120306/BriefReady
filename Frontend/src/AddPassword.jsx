import { useState } from "react";
import { Link } from "react-router-dom";
import AuthLayout from "./AuthLayout";
import { authRequest } from "./authApi";
import { useAuth } from "./authContext";

export default function AddPassword() {
    const { user, setUser } = useAuth();
    const [challenge, setChallenge] = useState("");
    const [pending, setPending] = useState(false);
    const [error, setError] = useState("");
    const [complete, setComplete] = useState(false);

    async function submit(event) {
        event.preventDefault();
        if (pending) return;

        const fields = new FormData(event.currentTarget);
        if (challenge && fields.get("password") !== fields.get("confirmation")) {
            setError("Enter the same password in both fields.");
            return;
        }

        setError("");
        setPending(true);
        try {
            if (!challenge) {
                const result = await authRequest("/password/setup/start", {});
                setChallenge(result.challenge_id);
            } else {
                const profile = await authRequest("/password/setup/complete", {
                    challenge_id: challenge,
                    code: fields.get("code"),
                    password: fields.get("password"),
                });
                setUser(profile);
                setComplete(true);
            }
        } catch (requestError) {
            setError(requestError.message || "Please try again.");
        } finally {
            setPending(false);
        }
    }

    return (
        <AuthLayout
            title="Add a BriefReady password"
            heading={<>Manage how you <em>sign in.</em></>}
            intro={user.can_add_password ? `We’ll verify your email at ${user.email}.` : undefined}
        >
            {complete || !user.can_add_password ? (
                <>
                    <p role="status">
                        {complete
                            ? "Password added. You can now sign in with Google or your email and BriefReady password."
                            : "Password setup is unavailable for this account."}
                    </p>
                    <Link className="text-link" to="/profile">Back to profile</Link>
                </>
            ) : (
                <form className="login-form register-form" onSubmit={submit}>
                    {challenge && (
                        <>
                            <label className="auth-field">
                                Email verification code
                                <span className="input-wrap">
                                    <input name="code" autoComplete="one-time-code" inputMode="numeric"
                                        pattern="[0-9]{6}" maxLength={6} required />
                                </span>
                            </label>
                            <label className="auth-field">
                                New BriefReady password
                                <span className="input-wrap">
                                    <input name="password" type="password" autoComplete="new-password"
                                        minLength={8} maxLength={128} required />
                                </span>
                            </label>
                            <label className="auth-field">
                                Confirm password
                                <span className="input-wrap">
                                    <input name="confirmation" type="password" autoComplete="new-password"
                                        minLength={8} maxLength={128} required />
                                </span>
                            </label>
                        </>
                    )}
                    <button className="sign-in-button" type="submit" disabled={pending}>
                        {pending ? "Please wait…" : challenge ? "Save password" : "Send verification code"}
                    </button>
                    {challenge && <small className="field-hint">The code expires in 10 minutes.</small>}
                    {error && <p className="field-error" role="alert">{error}</p>}
                </form>
            )}
        </AuthLayout>
    );
}
