import { BookFlipIcon } from "./LoadingBook";
import AvailabilityPicker from "./AvailabilityPicker";
import { availabilityModes, useAvailability } from "./availabilityPreference";
import ThemeToggle, { ThemeChoices } from "./ThemeToggle";
import { closePopup, expandFrom } from "./popupMotion";
import { useEffect, useId, useRef, useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "./authContext";
import { profileStorageKey, useProfileDetails } from "./profileDetails";
import "./AccountProfile.css";

export default function AccountProfile({ linkToProfile = false, placement = "sidebar", showThemeToggle = true, showProfileViewer = false }) {
    const { user, signOut } = useAuth();
    const navigate = useNavigate();
    const menuId = useId();
    const menu = useRef(null);
    const trigger = useRef(null);
    const profile = useProfileDetails(profileStorageKey(user));
    const availability = useAvailability(user?.id ?? user?.email);
    const [error, setError] = useState("");
    const [pending, setPending] = useState(false);

    useEffect(() => {
        if (!linkToProfile) return;

        function dismissOutside(event) {
            if (menu.current?.contains(event.target) || trigger.current?.contains(event.target)) return;
            closePopup(menu.current);
        }

        function dismissOnEscape(event) {
            if (event.defaultPrevented || event.key !== "Escape" || !menu.current?.matches(":popover-open")) return;
            event.preventDefault();
            closePopup(menu.current);
            trigger.current?.focus({ preventScroll: true });
        }

        document.addEventListener("click", dismissOutside);
        document.addEventListener("keydown", dismissOnEscape);
        return () => {
            document.removeEventListener("click", dismissOutside);
            document.removeEventListener("keydown", dismissOnEscape);
        };
    }, [linkToProfile]);

    function toggleMenu(event) {
        event.preventDefault();
        if (menu.current.matches(":popover-open")) closePopup(menu.current);
        else {
            menu.current.showPopover({ source: event.currentTarget });
            expandFrom(menu.current, event.currentTarget);
        }
    }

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

    const avatar = <span className="account-profile-avatar" aria-hidden="true">
        {profile.photo ? <img src={profile.photo} alt="" /> : initials || <i className="bi bi-person-fill" />}
    </span>;
    const identity = (
        <>
            {showProfileViewer && !user.is_guest ? <span className="account-avatar-status" data-mode={availability}>
                {avatar}
            </span> : avatar}
            <span className="account-profile-copy">
                <strong title={name}>{name}</strong>
                <small>{roleLabel}</small>
            </span>
        </>
    );

    return (
        <div className={`account-profile${linkToProfile ? " sidebar-profile" : ""}`} data-placement={placement}>
            <div className="account-profile-row">
                {linkToProfile ? (
                    <button ref={trigger} type="button" className="account-profile-identity account-profile-link"
                        popoverTarget={menuId} onClick={toggleMenu} aria-label={`Account options for ${name}`}
                        aria-description={showProfileViewer && !user.is_guest ? availabilityModes.find(({ id }) => id === availability).label : undefined}>
                        {identity}
                        <i className={`bi bi-chevron-${placement === "header" ? "down" : "up"} account-profile-chevron`} aria-hidden="true" />
                    </button>
                ) : <div className="account-profile-identity">{identity}</div>}

                {!linkToProfile && <button type="button" className="account-profile-sign-out"
                    onClick={handleSignOut} disabled={pending}
                    aria-label={pending ? "Signing out" : "Sign out"} title="Sign out">
                    <i className="bi bi-box-arrow-right" aria-hidden="true" />
                </button>}
            </div>

            {linkToProfile && (
                <div ref={menu} id={menuId} popover="manual" className={`account-profile-menu${showProfileViewer ? " account-profile-viewer" : ""}`} aria-label="Account options">
                    {showProfileViewer && <>
                        <div className="account-viewer-identity">
                            <div className="account-viewer-avatar">
                                {avatar}
                                {!user.is_guest && <AvailabilityPicker accountId={user.id ?? user.email} compact />}
                            </div>
                            <div><strong>{name}</strong><small>{user.email || roleLabel}</small></div>
                        </div>
                        <ThemeChoices />
                        <Link to="/dashboard/desk?view=messages" onClick={() => closePopup(menu.current)}>
                            <i className="bi bi-bell" aria-hidden="true" /> Messages and updates
                        </Link>
                    </>}
                    <NavLink to="/profile" onClick={() => closePopup(menu.current)}>
                        <i className="bi bi-person" aria-hidden="true" /> Profile
                    </NavLink>
                    <NavLink to="/settings" onClick={() => closePopup(menu.current)}>
                        <i className="bi bi-gear" aria-hidden="true" /> Settings
                    </NavLink>
                    {showThemeToggle && <ThemeToggle />}
                    {showProfileViewer && <Link to="/#faq" onClick={() => closePopup(menu.current)}>
                        <i className="bi bi-question-circle" aria-hidden="true" /> Help center
                    </Link>}
                    <div className={showProfileViewer ? "account-viewer-sign-out" : undefined}>
                        <button type="button" onClick={handleSignOut} disabled={pending}>
                            {pending ? <BookFlipIcon /> : <i className="bi bi-box-arrow-right" aria-hidden="true" />} {pending ? "Signing out…" : showProfileViewer ? "Sign out" : "Log out"}
                        </button>
                    </div>
                    {error && <p className="account-profile-error" role="alert">{error}</p>}
                </div>
            )}
            {!linkToProfile && error && <p className="account-profile-error" role="alert">{error}</p>}
        </div>
    );
}
