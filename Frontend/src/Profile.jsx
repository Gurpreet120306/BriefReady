import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "./authContext";
import { prepareProfilePhoto, profileStorageKey, saveProfileDetails, useProfileDetails } from "./profileDetails";
import "./Profile.css";

function todayForDateInput() {
    const now = new Date();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");
    return `${now.getFullYear()}-${month}-${day}`;
}

function ProfileDetails({ user, storageKey }) {
    const saved = useProfileDetails(storageKey);
    const [draft, setDraft] = useState(null);
    const [status, setStatus] = useState("");
    const [error, setError] = useState("");
    const [readingPhoto, setReadingPhoto] = useState(false);
    const photoInput = useRef(null);
    const details = draft ?? saved;
    const name = details.displayName || user?.name || "Guest profile";

    function update(field, value) {
        setDraft((current) => ({ ...(current ?? saved), [field]: value }));
        setStatus("");
        setError("");
    }

    async function choosePhoto(event) {
        const file = event.target.files[0];
        event.target.value = "";
        if (!file) return;

        setError("");
        setStatus("");
        setReadingPhoto(true);
        try {
            update("photo", await prepareProfilePhoto(file));
        } catch (photoError) {
            setError(photoError.name === "Error" ? photoError.message : "This image could not be opened. Choose another photo.");
        } finally {
            setReadingPhoto(false);
        }
    }

    const [saving, setSaving] = useState(false);

    async function saveProfile(event) {
        event.preventDefault();
        if (saving || readingPhoto || (!draft && !saved.legacy)) return;
        const current = draft ?? saved;
        setSaving(true);
        const next = {
            ...current,
            displayName: current.displayName.trim(),
            organization: current.organization.trim(),
            bio: current.bio.trim(),
        };

        try {
            await saveProfileDetails(storageKey, next);
            setDraft(null);
            setError("");
            setStatus(user ? "Profile saved to your account." : "Profile saved in this browser.");
        } catch (reason) {
            setStatus("");
            setError(reason.message || "Could not save your profile.");
        } finally {
            setSaving(false);
        }
    }

    if (saved.loading) return <p role="status">Loading profile…</p>;
    if (saved.error) return <p role="alert">{saved.error} Reload to try again.</p>;

    return (
        <section className="profile-details" aria-labelledby="profile-name">
            <div className="profile-identity">
                <div className="profile-avatar" aria-hidden="true">
                    {details.photo ? <img src={details.photo} alt="" /> : <i className="bi bi-person" />}
                </div>
                <div>
                    <h2 id="profile-name">{name}</h2>
                    <p>{user ? user.email : "Guest profile · Saved in this browser"}</p>
                </div>
            </div>
            <form className="profile-form" onSubmit={saveProfile} aria-label="Edit profile details">
                <fieldset disabled={saving} style={{ display: "contents" }}>
                <div className="profile-photo-actions">
                    <input ref={photoInput} type="file" hidden accept="image/jpeg,image/png,image/webp" onChange={choosePhoto} />
                    <button className="button button-secondary" type="button" disabled={readingPhoto}
                        onClick={() => photoInput.current?.click()}>
                        <i className="bi bi-image" aria-hidden="true" />
                        {readingPhoto ? "Preparing photo…" : details.photo ? "Change profile picture" : "Add profile picture"}
                    </button>
                    {details.photo && <button className="button button-quiet" type="button" disabled={readingPhoto}
                        onClick={() => update("photo", "")}>Remove photo</button>}
                    <p>JPG, PNG, or WebP up to 8 MB.</p>
                </div>
                <div className="profile-fields">
                    <label htmlFor="profile-display-name">Display name
                        <input id="profile-display-name" autoComplete="nickname" maxLength={80}
                            placeholder={user?.name || "Name shown on your profile"} value={details.displayName}
                            onChange={(event) => update("displayName", event.target.value)} />
                    </label>
                    <label htmlFor="profile-dob">Date of birth
                        <input id="profile-dob" type="date" autoComplete="bday" max={todayForDateInput()} value={details.dateOfBirth}
                            onChange={(event) => update("dateOfBirth", event.target.value)} />
                    </label>
                    <label htmlFor="profile-organization">Organization
                        <input id="profile-organization" autoComplete="organization" maxLength={100} value={details.organization}
                            onChange={(event) => update("organization", event.target.value)} />
                    </label>
                    <label className="profile-bio" htmlFor="profile-bio">Bio
                        <textarea id="profile-bio" rows={3} maxLength={300} value={details.bio}
                            onChange={(event) => update("bio", event.target.value)} />
                    </label>
                </div>
                <div className="profile-form-footer">
                    <p>{saved.legacy ? "These details are from this browser. Save to sync them to your account."
                        : user ? "Optional details. Saved to your account." : "Optional details. Saved in this browser."}</p>
                    <button className="button button-primary" type="submit" disabled={(!draft && !saved.legacy) || readingPhoto || saving}>{saving ? "Saving…" : "Save profile"}</button>
                </div>
                </fieldset>
                {status && <p className="profile-message" role="status">{status}</p>}
                {error && <p className="profile-message profile-error" role="alert">{error}</p>}
            </form>
            {user === null && <div className="profile-actions">
                <Link to="/login" className="button button-secondary">Sign in <i className="bi bi-arrow-right" aria-hidden="true" /></Link>
                <Link to="/register" className="button button-quiet">Create an account</Link>
            </div>}
        </section>
    );
}

export default function Profile() {
    const { user } = useAuth();
    const storageKey = profileStorageKey(user);

    return (
        <main className="profile-page">
            <nav className="workspace-bar" aria-label="Breadcrumb">
                <Link to="/dashboard">Workspace</Link>
                <i className="bi bi-chevron-right" aria-hidden="true" />
                <span aria-current="page">Profile</span>
            </nav>
            <h1>Profile</h1>
            {user?.can_add_password && (
                <Link className="button button-secondary" to="/account/password">
                    Add a BriefReady password
                </Link>
            )}
            {user === undefined ? <p role="status">Checking session…</p>
                : <ProfileDetails key={storageKey} user={user} storageKey={storageKey} />}
        </main>
    );
}
