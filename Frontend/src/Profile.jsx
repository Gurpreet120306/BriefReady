import { closePopup, dialogDismissal, showDialogFrom } from "./popupMotion";
import CallingCodeSelect from "./CallingCodeSelect";
import { splitCallingCode } from "./callingCodes";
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

function ProfilePhoneField({ id, label, value, onChange, required = false }) {
    const [preferredCode, setPreferredCode] = useState("+91");
    const parsed = splitCallingCode(value, preferredCode);
    const { code, number } = preferredCode === "" ? { code: "", number: value } : parsed;

    function changeCode(nextCode) {
        setPreferredCode(nextCode);
        if (!number) return;
        if (!nextCode) {
            onChange(value.startsWith("+") ? value : `${code}${number}`);
            return;
        }
        onChange(`${nextCode}${parsed.number.replace(/^\+/, "")}`);
    }

    function changeNumber(nextNumber) {
        const entered = nextNumber.replace(/[\s().-]/g, "");
        onChange(entered && !entered.startsWith("+") ? code + entered : entered);
    }

    const codeLength = code.length - 1;
    const pattern = code === "+91" || code === "+1" ? "[0-9]{10}"
        : code ? `[0-9]{${7 - codeLength},${15 - codeLength}}` : "[+][1-9][0-9]{6,14}";
    const formatHint = code === "+91" || code === "+1" ? "Enter a 10-digit number."
        : code ? "Enter a valid number for the selected calling code." : "Enter the full international number starting with +.";

    return (
        <div className="profile-phone-field">
            <label htmlFor={id}>{label}</label>
            <div className="profile-phone-input">
                <CallingCodeSelect label={`${label} country calling code`} value={code} onChange={changeCode} />
                <input id={id} type="tel" inputMode="tel" autoComplete={id === "profile-phone" ? "tel-national" : undefined}
                    maxLength={32} placeholder={code ? "Number" : "+ Country code and number"}
                    value={number} required={required} pattern={pattern} title={formatHint} aria-describedby={`${id}-hint`}
                    onChange={(event) => changeNumber(event.target.value)} />
            </div>
            <small className="profile-phone-hint" id={`${id}-hint`}>{formatHint}</small>
        </div>
    );
}

function ProfileDetails({ user, storageKey }) {
    const saved = useProfileDetails(storageKey);
    const [draft, setDraft] = useState(null);
    const [differentWhatsApp, setDifferentWhatsApp] = useState(null);
    const [status, setStatus] = useState("");
    const [error, setError] = useState("");
    const [readingPhoto, setReadingPhoto] = useState(false);
    const photoInput = useRef(null);
    const accountDialog = useRef(null);
    const [accountAction, setAccountAction] = useState("Deactivate account");

    function openAccountConfirmation(event, action) {
        setAccountAction(action);
        setStatus("");
        showDialogFrom(accountDialog.current, event.currentTarget);
    }
    const details = draft ?? saved;
    const showWhatsApp = differentWhatsApp ?? Boolean(details.whatsapp);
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

    function saveProfile(event) {
        event.preventDefault();
        if ((!draft && differentWhatsApp === null) || readingPhoto) return;
        const next = {
            ...details,
            displayName: details.displayName.trim(),
            organization: details.organization.trim(),
            bio: details.bio.trim(),
            contactEmail: details.contactEmail.trim(),
            phone: details.phone.trim(),
            whatsapp: showWhatsApp ? details.whatsapp.trim() : "",
        };

        try {
            saveProfileDetails(storageKey, next);
            setDraft(null);
            setDifferentWhatsApp(null);
            setError("");
            setStatus("Profile saved in this browser.");
        } catch {
            setStatus("");
            setError("This browser could not save your profile. Your edits are still in the form.");
        }
    }

    return (
        <section className="profile-details" aria-labelledby="profile-name">
            <form className="profile-form" onSubmit={saveProfile} aria-label="Edit profile details">
                <header className="profile-card-header">
                    <div className="profile-identity">
                        <div className="profile-avatar-control">
                            <input ref={photoInput} type="file" hidden accept="image/jpeg,image/png,image/webp" onChange={choosePhoto} />
                            <button className="profile-avatar-button" type="button" disabled={readingPhoto}
                                aria-label={readingPhoto ? "Preparing photo" : details.photo ? "Change profile picture" : "Add profile picture"}
                                aria-describedby="profile-photo-limit" title={details.photo ? "Change profile picture" : "Add profile picture"}
                                onClick={() => photoInput.current?.click()}>
                                <span className="profile-avatar" aria-hidden="true">
                                    {details.photo ? <img src={details.photo} alt="" /> : <i className="bi bi-person" />}
                                </span>
                                <span className="profile-camera" aria-hidden="true"><i className="bi bi-camera-fill" /></span>
                            </button>
                            <span id="profile-photo-limit" className="visually-hidden">JPG, PNG, or WebP up to 8 MB.</span>
                            {readingPhoto && <span className="visually-hidden" role="status">Preparing photo…</span>}
                        </div>
                        <div>
                            <h2 id="profile-name">{name}</h2>
                            <p>{user ? user.email : "Guest profile · Saved in this browser"}</p>
                        </div>
                    </div>
                    {details.photo && <button className="button button-quiet" type="button" disabled={readingPhoto}
                        onClick={() => update("photo", "")}>Remove photo</button>}
                </header>
                <div className="profile-form-content">
                    <fieldset className="profile-group">
                        <legend>Personal details</legend>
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
                    </fieldset>
                    <fieldset className="profile-group profile-contact">
                        <legend>Contact details</legend>
                        <div className="profile-fields">
                            <label htmlFor="profile-contact-email">Contact email
                                <input id="profile-contact-email" type="email" autoComplete="email" maxLength={254}
                                    placeholder={user?.email || "name@example.com"} value={details.contactEmail}
                                    onChange={(event) => update("contactEmail", event.target.value)} />
                            </label>
                            <ProfilePhoneField id="profile-phone" label="Phone number" value={details.phone}
                                onChange={(value) => update("phone", value)} />
                            <label className="profile-whatsapp-toggle">
                                <input type="checkbox" checked={showWhatsApp} onChange={(event) => {
                                    setDifferentWhatsApp(event.target.checked);
                                    setStatus("");
                                    setError("");
                                }} />
                                I use a different WhatsApp number
                            </label>
                            {showWhatsApp && <ProfilePhoneField id="profile-whatsapp" label="WhatsApp number"
                                value={details.whatsapp} required onChange={(value) => update("whatsapp", value)} />}
                        </div>
                    </fieldset>
                    <div className="profile-form-footer">
                        {user && <div className="profile-account-actions">
                            <button type="button" className="button button-secondary" aria-haspopup="dialog"
                                onClick={(event) => openAccountConfirmation(event, "Deactivate account")}>Deactivate account</button>
                            <button type="button" className="button button-primary" aria-haspopup="dialog"
                                onClick={(event) => openAccountConfirmation(event, "Delete account")}>Delete account</button>
                        </div>}
                        <button className="button button-primary" type="submit" disabled={(!draft && differentWhatsApp === null) || readingPhoto}>Save profile</button>
                    </div>
                    {status && <p className="profile-message" role="status">{status}</p>}
                    {error && <p className="profile-message profile-error" role="alert">{error}</p>}
                </div>
            </form>
            {user && <dialog ref={accountDialog} className="project-document-dialog profile-account-dialog"
                aria-labelledby="profile-account-action-title" aria-describedby="profile-account-action-description" {...dialogDismissal()}>
                <header className="card-heading">
                    <h2 id="profile-account-action-title">{accountAction}?</h2>
                </header>
                <p id="profile-account-action-description">
                    {accountAction === "Delete account"
                        ? "Deleting your account is permanent."
                        : "Deactivating your account suspends access."}
                    {" This preview only demonstrates the confirmation. Your account will stay active."}
                </p>
                <div className="brief-actions">
                    <button type="button" className="button button-secondary" autoFocus onClick={() => closePopup(accountDialog.current)}>Cancel</button>
                    <button type="button" className="button button-primary" onClick={() => {
                        closePopup(accountDialog.current);
                        setError("");
                        setStatus(`${accountAction} confirmed in preview. Your account is unchanged.`);
                    }}>Confirm in preview</button>
                </div>
            </dialog>}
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
            <h1>Profile</h1>
            {user?.is_guest && (
                <Link className="button button-secondary" to={user.username ? "/account/upgrade" : "/login"}>
                    {user.username ? "Link email and password" : "Continue as guest to activate your username"}
                </Link>
            )}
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
