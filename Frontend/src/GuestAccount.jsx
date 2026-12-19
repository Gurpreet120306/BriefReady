import LoadingBook, { BookFlipIcon } from "./LoadingBook";
import AnimatedError from "./AnimatedError";
import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import AuthLayout from "./AuthLayout";
import ResendCodeButton from "./ResendCodeButton";
import useOtpChallenge from "./useOtpChallenge";
import BirthDatePicker from "./BirthDatePicker";
import { authRequest } from "./authApi";
import { useAuth } from "./authContext";

function RequiredMark() {
    return <span className="text-link" aria-hidden="true"> *</span>;
}

function Field({ label, ...props }) {
    return (
        <label className="auth-field">
            <span>{label}<RequiredMark /></span>
            <span className="input-wrap"><input required {...props} /></span>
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

export default function GuestAccount() {
    const { user, setUser } = useAuth();
    const navigate = useNavigate();
    const [birthDate, setBirthDate] = useState({ month: "", day: "", year: "" });
    const otp = useOtpChallenge(user?.is_guest ? `guest-upgrade:${user.id}` : null);
    const challenge = otp.challenge;
    const [error, setError] = useState("");
    const [pending, setPending] = useState(false);

    if (user === undefined) return <LoadingBook>Checking your session…</LoadingBook>;
    if (!user?.is_guest || !user.username) return <Navigate to="/login" replace />;

    async function submit(event) {
        event.preventDefault();
        if (pending) return;
        const values = new FormData(event.currentTarget);
        setError("");
        setPending(true);
        try {
            if (!challenge) {
                const dateOfBirth = readBirthDate(values);
                if (!dateOfBirth) {
                    setError("Select a valid date of birth in the past.");
                    return;
                }
                const response = await authRequest("/guest/upgrade/start", {
                    date_of_birth: dateOfBirth,
                    email: values.get("email").trim(),
                    role: values.get("role"),
                });
                otp.start(response.challenge_id);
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
            otp.clear();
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
                {error && <AnimatedError key={error} message={error} />}
                <small className="field-hint">Fields marked with * are required.</small>
                {!challenge && (
                    <>
                        <Field label="Email" name="email" placeholder="e.g. maya@example.com" type="email" autoComplete="email" maxLength={254} />
                        <BirthDatePicker id="upgrade-dob" value={birthDate} onChange={setBirthDate}
                            hint="You’ll use this date if you need to reset your password." required />
                        <label className="auth-field auth-role-field">
                            <span>Permanent account role<RequiredMark /></span>
                            <select name="role" defaultValue="" required>
                                <option value="" disabled>Select Client or Developer</option>
                                <option value="client">Client</option>
                                <option value="developer">Developer</option>
                            </select>
                        </label>
                    </>
                )}
                {challenge && (
                    <>
                        <Field label="Verification code" name="code" placeholder="Enter the 6-digit code" autoComplete="one-time-code"
                            inputMode="numeric" pattern="[0-9]{6}" maxLength={6} />
                        <Field label="Password" name="password" placeholder="At least 8 characters" type="password" autoComplete="new-password"
                            minLength={8} maxLength={128} />
                        <Field label="Confirm password" name="confirmation" placeholder="Re-enter your password" type="password"
                            autoComplete="new-password" minLength={8} maxLength={128} />
                    </>
                )}
                <button type="submit" className="sign-in-button" disabled={pending}>
                    {pending && <BookFlipIcon />}{pending ? "Please wait…" : challenge ? "Verify and activate account" : "Send verification code"}
                </button>
                {challenge && <ResendCodeButton key={challenge} challengeId={challenge}
                    path="/guest/upgrade/resend" pending={pending} setPending={setPending} initialDeadline={otp.resendAt} onDeadlineChange={otp.rememberResend}
                    successMessage="A new code was sent. Use the latest email." />}
            </form>
            <p className="field-hint">Already have a BriefReady account? <Link className="text-link" to="/login">Sign in</Link></p>
        </AuthLayout>
    );
}
