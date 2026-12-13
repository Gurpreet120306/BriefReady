import "./AccountProfile.css";

export default function AccountLoading({ linkToProfile = false }) {
    return (
        <div className={`account-profile account-profile-loading${linkToProfile ? " sidebar-profile" : ""}`} role="status" aria-label="Loading account">
            <div className="account-profile-row" aria-hidden="true">
                <div className="account-profile-identity account-profile-loading-identity">
                    <span className="account-profile-avatar account-profile-loading-avatar" />
                    <span className="account-profile-copy account-profile-loading-copy">
                        <span className="account-profile-loading-line" />
                        <span className="account-profile-loading-line account-profile-loading-line-short" />
                    </span>
                </div>
                <span className="account-profile-loading-action" />
            </div>
        </div>
    );
}
