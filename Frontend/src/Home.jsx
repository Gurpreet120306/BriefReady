import { Link } from "react-router-dom";
import SiteNav from "./SiteNav";
import { BrandSymbol } from "./SiteNav";
import "./Site.css";

function BriefIllustration() {
    return (
        <div className="hero-art" aria-label="Illustration of a structured project brief" role="img">
            <div className="art-orbit art-orbit-one" /><div className="art-orbit art-orbit-two" />
            <div className="art-back-sheet" />
            <div className="art-sheet">
                <div className="art-sheet-head"><BrandSymbol /><strong>Project Brief</strong><i className="bi bi-three-dots" /></div>
                <div className="art-divider" />
                <div className="art-row"><span className="art-state state-done"><i className="bi bi-check-lg" /></span><span className="art-lines"><i /><i /></span></div>
                <div className="art-row"><span className="art-state state-open"><i className="bi bi-question-lg" /></span><span className="art-lines"><i /><i /></span></div>
                <div className="art-row"><span className="art-state state-missing"><i className="bi bi-x-lg" /></span><span className="art-lines"><i /><i /></span></div>
                <div className="art-sheet-foot"><span><i className="bi bi-stars" /> READY TO SHARE</span><span>65%</span></div>
            </div>
            <span className="orbit-node orbit-node-one" /><span className="orbit-node orbit-node-two" />
            <div className="art-floating-tag"><i className="bi bi-check-circle-fill" /><span><strong>Scope is clearer</strong><small>4 items confirmed</small></span></div>
        </div>
    );
}

export default function Home() {
    return (
        <div className="site-page" id="home">
            <SiteNav />
            <main>
                <section className="home-hero">
                    <div className="hero-copy">
                        <span className="hero-overline"><i className="bi bi-stars" /> FROM FIRST IDEA TO PROJECT PLAN</span>
                        <h1>Turn ideas into<br /><span>actionable briefs.</span></h1>
                        <p>Convert incomplete project requests into clear, structured briefs your whole team can act on.</p>
                        <div className="hero-actions"><Link to="/create" className="hero-button hero-button-primary"><i className="bi bi-stars" />Generate a Brief<i className="bi bi-arrow-right" /></Link><Link to="/dashboard" className="hero-button hero-button-outline"><i className="bi bi-folder2-open" />Your Brief</Link></div>
                        <div className="hero-proof"><span><i className="bi bi-check2-circle" /> Clarify what’s missing</span><span><i className="bi bi-check2-circle" /> Keep people in control</span></div>
                    </div>
                    <BriefIllustration />
                    <div className="hero-glow" />
                </section>

                <section className="how-section" id="about">
                    <div className="section-heading"><span>HOW BRIEFREADY WORKS</span><h2>A clear path from request to ready.</h2><p>Keep the original request visible while your team works through the open decisions.</p></div>
                    <div className="steps-grid">
                        <article className="step-card"><span className="step-number">01</span><span className="step-icon"><i className="bi bi-chat-square-text" /></span><h3>Start with a request</h3><p>Paste a client message or describe the project in your own words.</p></article>
                        <article className="step-card"><span className="step-number">02</span><span className="step-icon"><i className="bi bi-search" /></span><h3>Find the open questions</h3><p>See what’s confirmed, what needs clarification, and what’s missing.</p></article>
                        <article className="step-card"><span className="step-number">03</span><span className="step-icon"><i className="bi bi-file-earmark-check" /></span><h3>Build a brief together</h3><p>Edit the project brief, review deliverables, and share the next questions.</p></article>
                    </div>
                </section>

                <section className="home-faq" id="faq"><div><span className="faq-kicker">BUILT FOR BETTER HANDOFFS</span><h2>Good work starts with shared understanding.</h2></div><div className="faq-copy"><p>BriefReady turns a rough project request into a working brief. It keeps the client’s original words close, and makes assumptions and missing information easy to spot.</p><p>AI can help organize the request. People stay in control of what gets confirmed and shared.</p><Link to="/create" className="inline-link">Try it with a project request <i className="bi bi-arrow-right" /></Link></div></section>
            </main>
            <footer className="site-footer" id="feedback"><Link to="/" className="site-brand"><BrandSymbol /><span>Brief<span>Ready</span></span></Link><span>Have an idea to make this better?</span><a href="mailto:feedback@briefready.app">Send feedback <i className="bi bi-arrow-up-right" /></a><small>© 2026 BriefReady</small></footer>
        </div>
    );
}
