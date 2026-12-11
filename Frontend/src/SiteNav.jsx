import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import "./Site.css";

export function BrandSymbol() {
    return <span className="site-brand-symbol" aria-hidden="true"><svg viewBox="0 0 36 40" fill="none"><path d="M7 2.5h15l9 9v25H7a4 4 0 0 1-4-4v-26a4 4 0 0 1 4-4Z" fill="currentColor"/><path d="M22 2.5v8a2 2 0 0 0 2 2h7" stroke="#fff" strokeWidth="2"/><path d="M10 18h15M10 24h15M10 30h9" stroke="#fff" strokeWidth="2.3" strokeLinecap="round"/></svg></span>;
}

export default function SiteNav() {
    const [menuOpen, setMenuOpen] = useState(false);
    const { pathname } = useLocation();
    const fromCreate = pathname === "/create";
    const homeHref = fromCreate ? "/" : "#home";
    const sectionHref = (section) => fromCreate ? `/#${section}` : `#${section}`;

    return (
        <header className="site-nav-wrap">
            <nav className="site-nav" aria-label="Main navigation">
                <Link to="/" className="site-brand"><BrandSymbol /><span>Brief<span>Ready</span></span></Link>
                <button className="mobile-menu-toggle" type="button" aria-label={menuOpen ? "Close menu" : "Open menu"} aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}><i className={`bi ${menuOpen ? "bi-x-lg" : "bi-list"}`} /></button>
                <div className={`site-nav-links${menuOpen ? " is-open" : ""}`}>
                    <a className={!fromCreate ? "current" : ""} href={homeHref} onClick={() => setMenuOpen(false)}>Home</a>
                    <a href={sectionHref("about")} onClick={() => setMenuOpen(false)}>About</a>
                    <a href={sectionHref("faq")} onClick={() => setMenuOpen(false)}>FAQ</a>
                    <a href={sectionHref("feedback")} onClick={() => setMenuOpen(false)}>Feedback</a>
                </div>
                <Link to="/login" className="nav-profile" aria-label="Sign in to BriefReady"><span><i className="bi bi-person-fill" /></span><i className="bi bi-chevron-down" /></Link>
            </nav>
        </header>
    );
}
