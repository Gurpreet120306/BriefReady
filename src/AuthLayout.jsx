import { Link } from "react-router-dom";
import Brand from "./Brand";
import "./Login.css";

export default function AuthLayout({ heading, title, intro, children }) {
    return (
        <main className="login-page">
            <section className="login-story" aria-label="About BriefReady">
                <Brand />
                <div className="story-content">
                    <h2>{heading}</h2>
                    <p>Keep client requests, open decisions, and deliverables in one workspace.</p>
                </div>
            </section>
            <section className="login-panel" aria-labelledby="auth-title">
                <Brand className="mobile-brand" />
                <div className="login-card">
                    <Link to="/" className="auth-home-link">
                        <i className="bi bi-arrow-left" aria-hidden="true" />
                        Back to home
                    </Link>
                    <h1 id="auth-title">{title}</h1>
                    {intro && <p className="form-intro">{intro}</p>}
                    {children}
                </div>
                <div className="panel-footer">
                    <span>© 2026 BriefReady</span>
                    <a href="mailto:support@briefready.app">Help &amp; support <i className="bi bi-arrow-up-right" aria-hidden="true" /></a>
                </div>
            </section>
        </main>
    );
}
