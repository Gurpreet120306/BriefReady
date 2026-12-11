import { Link } from "react-router-dom";
import "./Profile.css";

export default function Profile() {
    return (
        <main className="profile-page">
            <nav className="workspace-bar" aria-label="Breadcrumb">
                <Link to="/dashboard">Workspace</Link>
                <i className="bi bi-chevron-right" aria-hidden="true" />
                <span aria-current="page">Profile</span>
            </nav>
            <h1>Profile</h1>
            <section className="profile-details" aria-labelledby="profile-name">
                <div className="profile-identity">
                    <div className="profile-avatar" aria-hidden="true"><i className="bi bi-person" /></div>
                    <div>
                        <h2 id="profile-name">Guest profile</h2>
                        <p>Sign in to view your account details.</p>
                    </div>
                </div>
                <dl className="profile-facts">
                    <div><dt>Account status</dt><dd>Signed out</dd></div>
                    <div><dt>Email address</dt><dd>Unavailable in guest mode</dd></div>
                </dl>
                <div className="profile-actions">
                    <Link to="/login" className="button button-primary">Sign in <i className="bi bi-arrow-right" aria-hidden="true" /></Link>
                    <Link to="/register" className="button button-secondary">Create an account</Link>
                </div>
            </section>
        </main>
    );
}
