import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import SiteNav from "./SiteNav";
import Brand from "./Brand";
import { examplePath, shuffleExamples } from "./exampleBriefs";
import "./Site.css";

const steps = [
    { title: "Start with a request", description: "Paste a client message or describe the idea in your own words." },
    { title: "Clarify the scope", description: "Review what’s confirmed and turn unclear or missing details into questions." },
    { title: "Share the brief", description: "Edit the brief and checklist once your team agrees on what to deliver." },
];

function BriefPreview({ example, paused, onPause, onNext }) {
    const [confirmed] = example.confirmed_requirements;
    const [unclear] = example.unclear_wording;
    const [missing] = example.missing_decisions;
    const requirements = [
        { kind: "confirmed", status: "Confirmed", icon: "check-lg", topic: confirmed.requirement, evidence: `“${confirmed.source_quote}”` },
        { kind: "unclear", status: "Unclear", icon: "question-lg", topic: unclear.quote, evidence: unclear.reason },
        { kind: "missing", status: "Missing", icon: "dash-lg", topic: missing.topic, evidence: missing.description },
    ];

    return (
        <figure className="brief-preview">
            <figcaption><span className="field-label">Example brief</span><strong><Link to={examplePath(example)}>{example.title}</Link></strong><i className="bi bi-file-earmark-text" aria-hidden="true" /></figcaption>
            <div className="preview-body">
                <div className="preview-source">
                    <span className="preview-label"><i className="bi bi-chat-left-quote" aria-hidden="true" /> Original request</span>
                    <blockquote>“{example.original_request}”</blockquote>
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
            <div className="example-controls">
                <button type="button" aria-label={paused ? "Play example rotation" : "Pause example rotation"}
                    title={paused ? "Play example rotation" : "Pause example rotation"} onClick={onPause}>
                    <i className={`bi ${paused ? "bi-play-fill" : "bi-pause-fill"}`} aria-hidden="true" />
                </button>
                <button type="button" onClick={onNext}>Next example <i className="bi bi-arrow-right" aria-hidden="true" /></button>
            </div>
        </figure>
    );
}

export default function Home() {
    const [examples] = useState(shuffleExamples);
    const [exampleIndex, setExampleIndex] = useState(0);
    const [paused, setPaused] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    const [interaction, setInteraction] = useState({ hover: false, focus: false });
    const example = examples[exampleIndex];

    useEffect(() => {
        if (paused || interaction.hover || interaction.focus) return undefined;
        const timer = window.setInterval(() => {
            if (!document.hidden) setExampleIndex((current) => (current + 1) % examples.length);
        }, 9000);
        return () => window.clearInterval(timer);
    }, [examples.length, interaction.focus, interaction.hover, paused]);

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
                                <Link to="/projects" className="hero-button hero-button-outline">Your projects <i className="bi bi-arrow-up-right" aria-hidden="true" /></Link>
                            </div>
                        </div>
                        <div className="preview-stage">
                            <div className="preview-layer preview-current"
                                onMouseEnter={() => setInteraction((current) => ({ ...current, hover: true }))}
                                onMouseLeave={() => setInteraction((current) => ({ ...current, hover: false }))}
                                onFocus={() => setInteraction((current) => ({ ...current, focus: true }))}
                                onBlur={(event) => {
                                    if (!event.currentTarget.contains(event.relatedTarget)) {
                                        setInteraction((current) => ({ ...current, focus: false }));
                                    }
                                }}>
                                <BriefPreview example={example} paused={paused}
                                    onPause={() => setPaused((current) => !current)}
                                    onNext={() => setExampleIndex((current) => (current + 1) % examples.length)}
                                />
                            </div>
                            {/* The tallest example sets the grid row height at the current width. */}
                            {examples.map((sample) => (
                                <div key={sample.slug} className="preview-layer preview-sizing" aria-hidden="true" inert>
                                    <BriefPreview example={sample} />
                                </div>
                            ))}
                            <span className="visually-hidden" aria-live={paused || interaction.focus ? "polite" : "off"}>
                                {example.title}
                            </span>
                        </div>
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
