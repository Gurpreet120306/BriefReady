import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import AccountProfile from "./AccountProfile";
import { useAuth } from "./authContext";
import Brand from "./Brand";
import ThemeToggle from "./ThemeToggle";

export default function SiteNav({ onFeedback }) {
    const [menuOpen, setMenuOpen] = useState(false);
    const { pathname, hash } = useLocation();
    const { user } = useAuth();
    const isHome = pathname === "/";
    const sectionHref = (section) => isHome ? `#${section}` : `/#${section}`;

    useEffect(() => {
        if (isHome && hash) document.getElementById(hash.slice(1))?.scrollIntoView();
    }, [isHome, hash]);

    return (
        <header className="site-nav-wrap">
            <nav className={`site-nav page-width${isHome ? " site-nav-with-theme" : ""}`} aria-label="Main navigation">
                <Brand />
                <button className="mobile-menu-toggle" type="button"
                    aria-label={menuOpen ? "Close menu" : "Open menu"} aria-expanded={menuOpen}
                    aria-controls="site-links" onClick={() => setMenuOpen((open) => !open)}
                    onKeyDown={(event) => { if (event.key === "Escape") setMenuOpen(false); }}>
                    <span className="mobile-menu-icon" aria-hidden="true"><span /><span /><span /></span>
                </button>
                <div id="site-links" className={`site-nav-links${menuOpen ? " is-open" : ""}`} onKeyDown={(event) => { if (event.key === "Escape") { setMenuOpen(false); event.currentTarget.previousElementSibling.focus(); } }}>
                    <a href={sectionHref("about")} onClick={() => setMenuOpen(false)}>How it works</a>
                    {user && <Link to="/projects" onClick={() => setMenuOpen(false)}>My Projects</Link>}
                    <a href={sectionHref("faq")} onClick={() => setMenuOpen(false)}>FAQ</a>
                    <button type="button" aria-haspopup="dialog" aria-controls="home-feedback-dialog" onClick={onFeedback}>Feedback</button>
                </div>
                {user ? <AccountProfile linkToProfile placement="header" showThemeToggle={!isHome} /> : (
                    <Link to="/login" className="hero-button hero-button-primary nav-sign-in" onClick={() => setMenuOpen(false)}>
                        Sign in
                    </Link>
                )}
                {isHome && <ThemeToggle compact />}
            </nav>
        </header>
    );
}
