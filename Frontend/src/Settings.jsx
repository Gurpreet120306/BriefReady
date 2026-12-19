import { BookFlipIcon } from "./LoadingBook";
import DeleteButton from "./DeleteButton";
import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "./authContext";
import { authRequest } from "./authApi";
import GuestSignupPrompt from "./GuestSignupPrompt";
import AvailabilityPicker from "./AvailabilityPicker";
import { PaletteChoices, ThemeChoices } from "./ThemeToggle";
import { closePopup, dialogDismissal, showDialogFrom } from "./popupMotion";
import "./Settings.css";

export default function Settings() {
    const { user, setUser } = useAuth();
    const navigate = useNavigate();
    const accountDialog = useRef(null);
    const [action, setAction] = useState("deactivate");
    const [confirmation, setConfirmation] = useState("");
    const [pending, setPending] = useState(false);
    const [error, setError] = useState("");
    const deleting = action === "delete";

    function openAccountDialog(event, nextAction) {
        setAction(nextAction);
        setConfirmation("");
        setError("");
        showDialogFrom(accountDialog.current, event.currentTarget);
    }

    async function confirmAccountAction(event) {
        event.preventDefault();
        if (pending || (deleting && confirmation !== "DELETE")) return;
        setPending(true);
        setError("");
        try {
            await authRequest(`/account/${action}`, {
                account_id: user.id,
                ...(deleting ? { confirmation } : {}),
            });
            navigate("/login", { replace: true, state: { accountAction: action } });
            setUser(null);
        } catch (failure) {
            setError(failure instanceof TypeError ? "Could not connect. Try again." : failure.message);
        } finally {
            setPending(false);
        }
    }

    if (user?.is_guest) return <main className="workspace-page settings-page">
        <header className="workspace-page-heading"><h1>Settings</h1></header>
        <section className="settings-card">
            <GuestSignupPrompt title="Sign in to use account settings">
                Sign in to manage your availability and account settings.
            </GuestSignupPrompt>
        </section>
    </main>;

    return <main className="workspace-page settings-page">
        <header className="workspace-page-heading"><h1>Settings</h1></header>
        <section className="settings-card" aria-labelledby="settings-appearance">
            <div><h2 id="settings-appearance">Appearance</h2><p>Choose Light, Dark, or match your system.</p></div>
            <ThemeChoices />
        </section>
        <section className="settings-card" aria-labelledby="settings-palette">
            <div><h2 id="settings-palette">Color theme</h2><p>Choose a palette for the whole site.</p></div>
            <PaletteChoices />
        </section>
        <section className="settings-card" aria-labelledby="settings-availability">
            <div><h2 id="settings-availability">Availability</h2>
                <p>Focus shows client online alerts only in Desk. Do not disturb hides those alerts.</p>
            </div>
            <AvailabilityPicker accountId={user?.id ?? user?.email} />
        </section>
        <section className="settings-card" aria-labelledby="settings-account">
            <h2 id="settings-account">Account</h2>
            <div className="settings-account-row">
                <div><strong>Profile details</strong><p>Edit your personal and contact information.</p></div>
                <Link to="/profile" className="button button-secondary">Open profile</Link>
            </div>
            {(user?.can_add_password || user?.has_password) && <div className="settings-account-row">
                <strong>BriefReady password</strong>
                <Link to={user.can_add_password ? "/account/password" : "/profile?view=more"}
                    className="button button-secondary">{user.can_add_password ? "Add password" : "Manage password"}</Link>
            </div>}
            <div className="settings-account-row">
                <div><strong>Deactivate account</strong><p>Sign out everywhere. Sign in again to restore your account.</p></div>
                <button type="button" className="button button-secondary" aria-haspopup="dialog"
                    onClick={(event) => openAccountDialog(event, "deactivate")}>Deactivate</button>
            </div>
            <div className="settings-account-row">
                <div><strong>Delete account</strong><p>Permanently remove your account and projects you own.</p></div>
                <DeleteButton className="settings-delete-trigger" label="Delete account" aria-haspopup="dialog"
                    onClick={(event) => openAccountDialog(event, "delete")} />
            </div>
        </section>
        <dialog ref={accountDialog} className="brief-share-dialog" aria-labelledby="settings-account-action-title"
            aria-describedby="settings-account-action-description" {...dialogDismissal(pending)}>
            <h2 id="settings-account-action-title">{deleting ? "Delete account permanently?" : "Deactivate account?"}</h2>
            <p id="settings-account-action-description">{deleting
                ? "This removes your profile, direct conversations, and projects you own, including collaborators’ access to those projects. Contributions to projects owned by others may remain."
                : "You’ll be signed out on all devices. Your projects and data stay saved. Sign in again to reactivate your account."}</p>
            <form className="settings-account-confirmation" onSubmit={confirmAccountAction} aria-busy={pending}>
                {deleting && <label htmlFor="settings-delete-confirmation">Type DELETE to confirm
                    <input id="settings-delete-confirmation" value={confirmation} onChange={(event) => setConfirmation(event.target.value)}
                        autoComplete="off" spellCheck={false} disabled={pending} required />
                </label>}
                {error && <p role="alert">{error}</p>}
                <div className="brief-actions">
                    <button type="button" className="button button-secondary" disabled={pending}
                        onClick={() => closePopup(accountDialog.current)}>Cancel</button>
                    <button type="submit" className={deleting ? "button settings-delete-confirm" : "button button-primary"}
                        disabled={pending || (deleting && confirmation !== "DELETE")}>
                        {pending && <BookFlipIcon />}{deleting ? (pending ? "Deleting…" : "Delete account") : (pending ? "Deactivating…" : "Deactivate")}
                    </button>
                </div>
            </form>
        </dialog>
    </main>;
}
