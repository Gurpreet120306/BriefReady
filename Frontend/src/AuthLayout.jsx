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
                    <div className="login-example paper-note note-unclear">
                        <span className="preview-label"><i className="bi bi-file-earmark-text" aria-hidden="true" /> Example project brief</span>
                        <strong>E-commerce website</strong>
                        <p>Payment integration · Delivery date to confirm</p>
                    </div>
                </div>
            </section>
            <section className="login-panel" aria-labelledby="auth-title">
                <Brand className="mobile-brand" />
                <div className="login-card">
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
