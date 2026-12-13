import { Link } from "react-router-dom";
import SiteNav from "./SiteNav";
import Brand from "./Brand";
import "./Site.css";

const requirements = [
    { kind: "confirmed", status: "Confirmed", icon: "check-lg", topic: "Payment integration", evidence: "Payments are in scope." },
    { kind: "unclear", status: "Unclear", icon: "question-lg", topic: "Delivery deadline", evidence: "“ASAP” needs a date." },
    { kind: "missing", status: "Missing", icon: "dash-lg", topic: "Number of pages", evidence: "Ask for a page list." },
];

const steps = [
    { title: "Start with a request", description: "Paste a client message or describe the idea in your own words." },
    { title: "Clarify the scope", description: "Review what’s confirmed and turn unclear or missing details into questions." },
    { title: "Share the brief", description: "Edit the brief and checklist once your team agrees on what to deliver." },
];

function BriefPreview() {
    return (
        <figure className="brief-preview">
            <figcaption><span className="field-label">Example brief</span><strong>E-commerce website</strong><i className="bi bi-file-earmark-text" aria-hidden="true" /></figcaption>
            <div className="preview-body">
                <div className="preview-source">
                    <span className="preview-label"><i className="bi bi-chat-left-quote" aria-hidden="true" /> Original request</span>
                    <blockquote>“Build a modern e-commerce website with <mark>payment integration</mark>. I need it <mark>ASAP</mark>.”</blockquote>
                </div>

                <div className="preview-requirements">
                    <span className="preview-label"><i className="bi bi-list-check" aria-hidden="true" /> Scope review</span>
                    <ul className="preview-notes">
                        {requirements.map(({ kind, status, icon, topic, evidence }) => (
                            <li className={`paper-note note-${kind}`} key={topic}>
                                <span className="note-label"><i className={`bi bi-${icon}`} aria-hidden="true" />{status}</span>
                                <strong>{topic}</strong>
                                <p>{evidence}</p>
                            </li>
                        ))}
                    </ul>
                </div>
            </div>
        </figure>
    );
}

export default function Home() {
    return (
        <div className="site-page">
            <SiteNav />
            <main id="home">
                <section className="home-hero">
                    <div className="hero-inner page-width">
                        <div className="hero-copy">
                            <h1>From first ask<br className="hero-break" /> to <em>clear scope.</em></h1>
                            <p>Turn a client request into a project brief. See what’s confirmed and what you still need to ask.</p>
                            <div className="hero-actions">
                                <Link to="/create" className="hero-button hero-button-primary">Generate a brief <i className="bi bi-arrow-right" aria-hidden="true" /></Link>
                                <Link to="/dashboard" className="hero-button hero-button-outline">View example <i className="bi bi-arrow-up-right" aria-hidden="true" /></Link>
                            </div>
                        </div>
                        <div className="preview-stage"><BriefPreview /></div>
                    </div>
                </section>
                <section className="how-section page-width" id="about" aria-labelledby="how-title">
                    <div className="section-heading"><h2 id="how-title">How it works</h2></div>
                    <ol className="steps-grid">{steps.map((step, index) => (
                        <li key={step.title}>
                            <span className="step-index" aria-hidden="true">0{index + 1}</span>
                            <div><h3>{step.title}</h3><p>{step.description}</p></div>
                        </li>
                    ))}</ol>
                </section>
                <section className="home-faq page-width" id="faq" aria-labelledby="faq-title">
                    <h2 id="faq-title">Frequently asked questions</h2>
                    <div className="faq-copy">
                        <details><summary>Who can start a brief?</summary><p>Clients can start with their own idea. Freelancers, developers, and agencies can start with a client’s message.</p></details>
                        <details><summary>Who confirms the requirements?</summary><p>AI organizes the request and flags open questions. You decide what goes into the brief before sharing it.</p></details>
                    </div>
                </section>
            </main>
            <footer className="site-footer page-width" id="feedback"><Brand /><a href="mailto:feedback@briefready.app">Send feedback <i className="bi bi-arrow-up-right" aria-hidden="true" /></a><small>© 2026 BriefReady</small></footer>
        </div>
    );
}
