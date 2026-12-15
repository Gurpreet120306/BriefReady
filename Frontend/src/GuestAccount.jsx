import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import AuthLayout from "./AuthLayout";
import { authRequest } from "./authApi";
import { useAuth } from "./authContext";

function Field({ label, ...props }) {
    return (
        <label className="auth-field">
            {label}
            <span className="input-wrap"><input required {...props} /></span>
        </label>
    );
}

export default function GuestAccount() {
    const { user, setUser } = useAuth();
    const navigate = useNavigate();
    const [challenge, setChallenge] = useState("");
    const [error, setError] = useState("");
    const [pending, setPending] = useState(false);

    if (user === undefined) return <p role="status">Checking your session…</p>;
    if (!user?.is_guest || !user.username) return <Navigate to="/login" replace />;

    async function submit(event) {
        event.preventDefault();
        if (pending) return;
        const values = new FormData(event.currentTarget);
        setError("");
        setPending(true);
        try {
            if (!challenge) {
                const response = await authRequest("/guest/upgrade/start", {
                    email: values.get("email").trim(),
                    role: values.get("role"),
                });
                setChallenge(response.challenge_id);
                return;
            }

            if (values.get("password") !== values.get("confirmation")) {
                setError("Enter the same password in both fields.");
                return;
            }

            const profile = await authRequest("/guest/upgrade/complete", {
                challenge_id: challenge,
                code: values.get("code"),
                password: values.get("password"),
            });
            navigate("/", { replace: true });
            setUser(profile);
        } catch (requestError) {
            setError(requestError.message || "Please try again.");
        } finally {
            setPending(false);
        }
    }

    return (
        <AuthLayout
            heading={<>Explore <em>BriefReady.</em></>}
            title="Link email and password"
            intro={challenge ? "Enter the code sent to your email." : undefined}
        >
            <form key={challenge || "details"} className="login-form register-form" onSubmit={submit}>
                {!challenge && (
                    <>
                        <Field label="Email" name="email" type="email" autoComplete="email" maxLength={254} />
                        <label className="auth-field auth-role-field">
                            Permanent account role
                            <select name="role" defaultValue="" required>
                                <option value="" disabled>Choose a role</option>
                                <option value="client">Client</option>
                                <option value="developer">Developer</option>
                            </select>
                        </label>
                    </>
                )}
                {challenge && (
                    <>
                        <Field label="Verification code" name="code" autoComplete="one-time-code"
                            inputMode="numeric" pattern="[0-9]{6}" maxLength={6} />
                        <Field label="Password" name="password" type="password" autoComplete="new-password"
                            minLength={8} maxLength={128} />
                        <Field label="Confirm password" name="confirmation" type="password"
                            autoComplete="new-password" minLength={8} maxLength={128} />
                    </>
                )}
                <button type="submit" className="sign-in-button" disabled={pending}>
                    {pending ? "Please wait…" : challenge ? "Verify and activate account" : "Send verification code"}
                </button>
                {error && <p className="field-error" role="alert">{error}</p>}
            </form>
        </AuthLayout>
    );
}
