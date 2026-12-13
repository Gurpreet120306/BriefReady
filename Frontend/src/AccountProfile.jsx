import { useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "./authContext";
import { profileStorageKey, useProfileDetails } from "./profileDetails";
import "./AccountProfile.css";

export default function AccountProfile({ linkToProfile = false }) {
    const { user, signOut } = useAuth();
    const navigate = useNavigate();
    const profile = useProfileDetails(profileStorageKey(user));
    const [error, setError] = useState("");
    const [pending, setPending] = useState(false);

    if (!user) return null;

    const name = profile.displayName || user.name || "Member";
    const nameParts = name.trim().split(/\s+/).filter(Boolean);
    const initials = [
        nameParts[0]?.[0],
        nameParts.length > 1 ? nameParts.at(-1)[0] : "",
    ].join("").toUpperCase();

    const roleLabel = {
        developer: "Developer",
        client: "Client",
    }[user.role] ?? "Member";

    async function handleSignOut() {
        setError("");
        setPending(true);

        try {
            await signOut();
            navigate("/", { replace: true });
        } catch (signOutError) {
            setError(signOutError.message || "Could not sign out. Try again.");
        } finally {
            setPending(false);
        }
    }

    const identity = (
        <>
            <span className="account-profile-avatar" aria-hidden="true">
                {profile.photo ? <img src={profile.photo} alt="" /> : initials || <i className="bi bi-person-fill" />}
            </span>
            <span className="account-profile-copy">
                <strong title={name}>{name}</strong>
                <small>{roleLabel}</small>
            </span>
        </>
    );

    return (
        <div className={`account-profile${linkToProfile ? " sidebar-profile" : ""}`}>
            <div className="account-profile-row">
                {linkToProfile ? (
                    <NavLink className="account-profile-identity account-profile-link" to="/profile" aria-label={`Profile for ${name}`} title="Profile">
                        {identity}
                    </NavLink>
                ) : <div className="account-profile-identity">{identity}</div>}

                <button
                    type="button"
                    className="account-profile-sign-out"
                    onClick={handleSignOut}
                    disabled={pending}
                    aria-label={pending ? "Signing out" : "Sign out"}
                    title="Sign out"
                >
                    <i className="bi bi-box-arrow-right" aria-hidden="true" />
                </button>
            </div>

            {error && <p className="account-profile-error" role="alert">{error}</p>}
        </div>
    );
}
