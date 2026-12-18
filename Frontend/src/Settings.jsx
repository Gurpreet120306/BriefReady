import DeleteButton from "./DeleteButton";
import { useEffect, useId, useRef, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { useAuth } from "./authContext";
import AvailabilityPicker from "./AvailabilityPicker";
import { PaletteChoices, ThemeChoices } from "./ThemeToggle";
import { closePopup, dialogDismissal, showDialogFrom } from "./popupMotion";
import "./Settings.css";

function DeleteAccount({ onConfirm }) {
    const [expanded, setExpanded] = useState(false);
    const trigger = useRef(null);
    const cancel = useRef(null);
    const actionsId = useId();

    useEffect(() => {
        if (expanded) cancel.current?.focus({ preventScroll: true });
    }, [expanded]);

    function close() {
        setExpanded(false);
        requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
    }

    return <div className="settings-delete" data-expanded={expanded} onKeyDown={(event) => {
        if (!expanded || event.key !== "Escape") return;
        event.preventDefault();
        close();
    }}>
        <DeleteButton ref={trigger} className="settings-delete-trigger" label="Delete account"
            aria-expanded={expanded} aria-controls={actionsId} inert={expanded} onClick={() => setExpanded(true)} />
        <div id={actionsId} className="settings-delete-actions" inert={!expanded}>
            <button type="button" className="button settings-delete-confirm" onClick={() => { onConfirm(); close(); }}>
                Confirm
            </button>
            <button type="button" className="button button-secondary" ref={cancel} onClick={close}>
                Cancel
            </button>
        </div>
    </div>;
}

export default function Settings() {
    const { user } = useAuth();
    const deactivateDialog = useRef(null);
    const [status, setStatus] = useState("");

    if (user?.is_guest) return <Navigate to="/profile" replace />;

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
                <strong>Deactivate account</strong>
                <button type="button" className="button button-secondary" aria-haspopup="dialog"
                    onClick={(event) => showDialogFrom(deactivateDialog.current, event.currentTarget)}>Deactivate</button>
            </div>
            <div className="settings-account-row">
                <div><strong>Delete account</strong><p>Account deletion is simulated in this preview.</p></div>
                <DeleteAccount onConfirm={() => setStatus("Deletion preview confirmed.")} />
            </div>
            {status && <p role="status">{status}</p>}
        </section>
        <dialog ref={deactivateDialog} className="brief-share-dialog" aria-labelledby="settings-deactivate-title" {...dialogDismissal()}>
            <h2 id="settings-deactivate-title">Deactivate account?</h2>
            <p>Account deactivation is simulated in this preview.</p>
            <div className="brief-actions">
                <button type="button" className="button button-secondary" onClick={() => closePopup(deactivateDialog.current)}>Cancel</button>
                <button type="button" className="button button-primary" onClick={() => {
                    closePopup(deactivateDialog.current);
                    setStatus("Deactivation preview confirmed.");
                }}>Confirm</button>
            </div>
        </dialog>
    </main>;
}
