import BirthDatePicker from "./BirthDatePicker";
import { startTourEvent } from "./GuidedTour";
import { PasswordSetupForm } from "./AddPassword";
import { closePopup, dialogDismissal, showDialogFrom } from "./popupMotion";
import CallingCodeSelect from "./CallingCodeSelect";
import { splitCallingCode } from "./callingCodes";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "./authContext";
import { accountRequest } from "./accountApi";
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
            <label htmlFor={id}>
                {label}{required && <span className="text-link" aria-hidden="true"> *</span>}
            </label>
            <div className="profile-phone-input">
                <CallingCodeSelect label={`${label} country calling code`} value={code} onChange={changeCode} />
                <input id={id} type="tel" inputMode="tel" autoComplete={id === "profile-phone" ? "tel-national" : undefined}
                    maxLength={32} placeholder={code ? "Enter phone number" : "e.g. +91 98765 43210"}
                    value={number} required={required} pattern={pattern} title={formatHint} aria-describedby={`${id}-hint`}
                    onChange={(event) => changeNumber(event.target.value)} />
            </div>
            <small className="profile-phone-hint" id={`${id}-hint`}>{formatHint}</small>
        </div>
    );
}

function ProfileDetails({ user, storageKey }) {
    const localProfile = useProfileDetails(storageKey);
    const accountId = user?.id;
    const cachedProfile = useRef(localProfile);
    const [serverProfile, setServerProfile] = useState(null);
    const [loadError, setLoadError] = useState("");
    const [loadAttempt, setLoadAttempt] = useState(0);
    const [saving, setSaving] = useState(false);
    const [draft, setDraft] = useState(null);
    const [birthDateDraft, setBirthDateDraft] = useState(null);
    const [nameEdit, setNameEdit] = useState(null);
    const nameEditButton = useRef(null);
    const [differentWhatsApp, setDifferentWhatsApp] = useState(null);
    const [status, setStatus] = useState("");
    const [error, setError] = useState("");
    const [readingPhoto, setReadingPhoto] = useState(false);
    const photoInput = useRef(null);
    const accountDialog = useRef(null);
    const passwordDialog = useRef(null);
    const revealRequest = useRef(0);
    const [passwordMode, setPasswordMode] = useState(null);
    const [revealedPassword, setRevealedPassword] = useState("");
    const canRevealPassword = Boolean(user?.demo_password_reveal);

    useEffect(() => {
        if (!revealedPassword) return;
        const hide = () => setRevealedPassword("");
        const timeout = window.setTimeout(hide, 15000);
        window.addEventListener("blur", hide);
        return () => {
            window.clearTimeout(timeout);
            window.removeEventListener("blur", hide);
        };
    }, [revealedPassword]);

    function openPasswordDialog(event, mode) {
        revealRequest.current++;
        setRevealedPassword("");
        setPasswordMode(mode);
        showDialogFrom(passwordDialog.current, event.currentTarget);
    }
    const [accountAction, setAccountAction] = useState("Deactivate account");

    function openAccountConfirmation(event, action) {
        setAccountAction(action);
        setStatus("");
        showDialogFrom(accountDialog.current, event.currentTarget);
    }
    useEffect(() => {
        if (!accountId) return;
        let active = true;

        accountRequest(accountId, "profile").then((profile) => {
            if (!active) return;
            setServerProfile(profile);
            if (profile.details) {
                try {
                    saveProfileDetails(storageKey, { ...cachedProfile.current, ...profile.details });
                } catch {
                    // A browser cache failure does not prevent using the account profile.
                }
            }
        }).catch((loadFailure) => {
            if (active) setLoadError(loadFailure.message || "Could not load your profile.");
        });

        return () => { active = false; };
    }, [accountId, storageKey, loadAttempt]);

    const saved = serverProfile?.details
        ? { ...localProfile, ...serverProfile.details }
        : localProfile;
    const hasBrowserProfile = Boolean(accountId && serverProfile?.version === 0
        && Object.values(localProfile).some(Boolean));
    const hasEdits = draft !== null || birthDateDraft !== null
        || differentWhatsApp !== null || hasBrowserProfile;
    const details = draft ?? saved;
    const [savedYear, savedMonth, savedDay] = (details.dateOfBirth || "").split("-").map(Number);
    const birthDate = birthDateDraft ?? {
        year: savedYear || "",
        month: savedMonth || "",
        day: savedDay || "",
    };

    function editBirthDate(value) {
        setBirthDateDraft(value);
        setStatus("");
        setError("");
    }
    const showWhatsApp = differentWhatsApp ?? Boolean(details.whatsapp);
    const name = details.displayName || user?.name || "Guest profile";

    function update(field, value) {
        setDraft((current) => ({ ...(current ?? saved), [field]: value }));
        setStatus("");
        setError("");
    }

    function finishNameEdit(apply) {
        if (apply) update("displayName", nameEdit.trim());
        setNameEdit(null);
        requestAnimationFrame(() => nameEditButton.current?.focus());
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

    async function saveProfile(event) {
        event.preventDefault();
        if (!hasEdits || readingPhoto || saving || (accountId && !serverProfile)) return;
        let dateOfBirth = details.dateOfBirth;
        if (birthDateDraft) {
            const { year, month, day } = birthDateDraft;
            if (!year && !month && !day) {
                dateOfBirth = "";
            } else {
                const date = new Date(year, month - 1, day);
                const iso = [year, month, day].map((part) => String(part).padStart(2, "0")).join("-");
                if (date.getFullYear() !== year || date.getMonth() !== month - 1
                    || date.getDate() !== day || iso > todayForDateInput()) {
                    setError("Select a valid month, day, and year for your date of birth.");
                    return;
                }
                dateOfBirth = iso;
            }
        }
        const next = {
            ...details,
            dateOfBirth,
            displayName: details.displayName.trim(),
            username: details.username.trim(),
            organization: details.organization.trim(),
            bio: details.bio.trim(),
            contactEmail: details.contactEmail.trim(),
            phone: details.phone.trim(),
            whatsapp: showWhatsApp ? details.whatsapp.trim() : "",
        };

        setSaving(true);
        setError("");
        setStatus("");
        try {
            if (accountId) {
                const nextProfile = await accountRequest(accountId, "profile", {
                    version: serverProfile.version,
                    details: next,
                });
                setServerProfile(nextProfile);
                try {
                    saveProfileDetails(storageKey, nextProfile.details);
                } catch {
                    // MongoDB already saved the profile.
                }
            } else {
                saveProfileDetails(storageKey, next);
            }

            setDraft(null);
            setBirthDateDraft(null);
            setDifferentWhatsApp(null);
            setStatus(accountId ? "Profile saved to your account." : "Profile saved in this browser.");
        } catch (saveError) {
            setError(saveError.message || "Could not save your profile. Your edits are still in the form.");
        } finally {
            setSaving(false);
        }
    }

    const currentRevealRequest = revealRequest.current;

    if (accountId && !serverProfile) {
        return loadError ? (
            <section className="profile-details" aria-label="Profile loading error">
                <p role="alert">{loadError}</p>
                <button type="button" className="button button-secondary" onClick={() => {
                    setLoadError("");
                    setLoadAttempt((attempt) => attempt + 1);
                }}>Retry</button>
            </section>
        ) : <p role="status">Loading your profile…</p>;
    }


    return (
        <section className="profile-details" aria-labelledby="profile-name">
            <form className="profile-form" onSubmit={saveProfile} aria-label="Edit profile details" inert={saving}>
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
                            <div className="profile-name-row">
                                <h2 id="profile-name" className={nameEdit === null ? undefined : "visually-hidden"}>{name}</h2>
                                {nameEdit === null ? (
                                    <button ref={nameEditButton} type="button" className="icon-button profile-name-edit"
                                        aria-label="Edit display name" onClick={() => setNameEdit(details.displayName || user?.name || "")}>
                                        <i className="bi bi-pencil" aria-hidden="true" />
                                    </button>
                                ) : (
                                    <div className="profile-name-editor">
                                        <input aria-label="Display name" placeholder="e.g. Maya Singh" autoComplete="nickname" maxLength={80} autoFocus
                                            value={nameEdit} onChange={(event) => setNameEdit(event.target.value)}
                                            onKeyDown={(event) => {
                                                if (event.nativeEvent.isComposing || !["Enter", "Escape"].includes(event.key)) return;
                                                event.preventDefault();
                                                finishNameEdit(event.key === "Enter");
                                            }} />
                                        <button type="button" className="icon-button" aria-label="Apply display name"
                                            onClick={() => finishNameEdit(true)}><i className="bi bi-check2" aria-hidden="true" /></button>
                                        <button type="button" className="icon-button" aria-label="Cancel display name edit"
                                            onClick={() => finishNameEdit(false)}><i className="bi bi-x-lg" aria-hidden="true" /></button>
                                    </div>
                                )}
                            </div>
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
                        <label htmlFor="profile-username">Username
                            <input id="profile-username" autoComplete="username" autoCapitalize="none" spellCheck={false}
                                maxLength={40} placeholder="e.g. maya_singh" value={details.username} onChange={(event) => update("username", event.target.value)} />
                        </label>
                        <div className="profile-birth-date">
                            <BirthDatePicker id="profile-dob" value={birthDate} onChange={editBirthDate}
                                hint="Used when resetting your password." />
                            {(birthDate.year || birthDate.month || birthDate.day) && (
                                <button type="button" className="text-link"
                                    onClick={() => editBirthDate({ year: "", month: "", day: "" })}>
                                    Clear date
                                </button>
                            )}
                        </div>
                        <div className="profile-organization-row">
                            <label htmlFor="profile-organization">Organization
                                <input id="profile-organization" autoComplete="organization" maxLength={100} placeholder="e.g. Acme Studio" value={details.organization}
                                    onChange={(event) => update("organization", event.target.value)} />
                            </label>
                            {user?.can_add_password && (
                                <button type="button" className="button button-secondary profile-password-trigger"
                                    aria-haspopup="dialog" aria-controls="profile-password-dialog"
                                    onClick={(event) => openPasswordDialog(event, "setup")}>
                                    Add a BriefReady password
                                </button>
                            )}
                            {user?.has_password && !user.can_add_password && (
                                <div className="profile-password-field">
                                    <label htmlFor="profile-password-status">BriefReady password</label>
                                    <div className="profile-password-control">
                                        <div className="profile-password-value">
                                            <input id="profile-password-status" readOnly autoComplete="off"
                                                value={canRevealPassword ? revealedPassword : ""} placeholder="••••••••" />
                                            {canRevealPassword && <button type="button" className="icon-button profile-password-eye"
                                                aria-label={revealedPassword ? "Hide demo password" : "Reveal demo password with verification code"}
                                                onClick={(event) => {
                                                    if (revealedPassword) setRevealedPassword("");
                                                    else openPasswordDialog(event, "reveal");
                                                }}>
                                                <i className={revealedPassword ? "bi bi-eye-slash" : "bi bi-eye"} aria-hidden="true" />
                                            </button>}
                                        </div>
                                        <button type="button" className="button button-secondary" aria-haspopup="dialog"
                                            aria-controls="profile-password-dialog" onClick={(event) => openPasswordDialog(event, "change")}>
                                            Change
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>
                        <label className="profile-bio" htmlFor="profile-bio">Bio
                            <textarea id="profile-bio" rows={3} maxLength={300} placeholder="Tell us a little about yourself" value={details.bio}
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
                        <button className="button button-primary" type="submit" disabled={!hasEdits || readingPhoto || saving}>{saving ? "Saving…" : "Save profile"}</button>
                    </div>
                    {hasBrowserProfile && <p className="profile-message">Select Save profile to copy these browser details to your account.</p>}
                    {status && <p className="profile-message" role="status">{status}</p>}
                    {error && <p className="profile-message profile-error" role="alert">{error}</p>}
                </div>
            </form>
            <dialog ref={passwordDialog} id="profile-password-dialog" className="project-document-dialog profile-password-dialog"
                aria-labelledby="profile-password-title" {...dialogDismissal()}
                onClose={() => { revealRequest.current++; setPasswordMode(null); }}>
                <header className="card-heading">
                    <h2 id="profile-password-title">{passwordMode === "reveal" ? "Reveal demo password" : passwordMode === "change" ? "Change BriefReady password" : "Add a BriefReady password"}</h2>
                    <button type="button" className="icon-button" aria-label="Close password setup"
                        onClick={() => closePopup(passwordDialog.current)}><i className="bi bi-x-lg" aria-hidden="true" /></button>
                </header>
                {user && passwordMode && <>
                    <p>We’ll verify your email at {user.email}.</p>
                    <PasswordSetupForm inDialog mode={passwordMode} onReveal={(password) => {
                        if (revealRequest.current !== currentRevealRequest || !passwordDialog.current?.open || !canRevealPassword) return;
                        setRevealedPassword(password);
                        closePopup(passwordDialog.current);
                    }} />
                </>}
            </dialog>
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
            <header className="profile-page-heading">
                <h1>Profile</h1>
                {user && <button type="button" className="button button-secondary"
                    onClick={() => window.dispatchEvent(new Event(startTourEvent))}>
                    <i className="bi bi-compass" aria-hidden="true" /> Guided tour
                </button>}
            </header>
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
