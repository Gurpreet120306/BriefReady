import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import AccountProfile from "./AccountProfile";
import AccountLoading from "./AccountLoading";
import { useAuth } from "./authContext";
import Brand from "./Brand";

export default function SiteNav() {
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
            <nav className="site-nav page-width" aria-label="Main navigation">
                <Brand />
                <button className="mobile-menu-toggle" type="button" aria-label={menuOpen ? "Close menu" : "Open menu"} aria-expanded={menuOpen} aria-controls="site-links" onClick={() => setMenuOpen(!menuOpen)}><i className={`bi ${menuOpen ? "bi-x-lg" : "bi-list"}`} aria-hidden="true" /></button>
                <div id="site-links" className={`site-nav-links${menuOpen ? " is-open" : ""}`} onKeyDown={(event) => { if (event.key === "Escape") { setMenuOpen(false); event.currentTarget.previousElementSibling.focus(); } }}>
                    <a href={sectionHref("about")} onClick={() => setMenuOpen(false)}>How it works</a>
                    {user && <Link to="/projects" onClick={() => setMenuOpen(false)}>My Projects</Link>}
                    <a href={sectionHref("faq")} onClick={() => setMenuOpen(false)}>FAQ</a>
                    <a href={sectionHref("feedback")} onClick={() => setMenuOpen(false)}>Feedback</a>
                </div>
                {user === undefined ? <AccountLoading linkToProfile /> : user ? <AccountProfile linkToProfile /> : (
                    <Link to="/login" className="hero-button hero-button-primary nav-sign-in" onClick={() => setMenuOpen(false)}>
                        Sign in
                    </Link>
                )}
            </nav>
        </header>
    );
}
