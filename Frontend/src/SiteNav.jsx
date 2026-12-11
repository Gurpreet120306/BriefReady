import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import AccountProfile from "./AccountProfile";
import { useAuth } from "./authContext";
import "./Site.css";

export function BrandSymbol() {
    return (
        <span className="site-brand-symbol" aria-hidden="true">
            <svg viewBox="0 0 36 40" fill="none">
                <path
                    d="M7 2.5h15l9 9v25H7a4 4 0 0 1-4-4v-26a4 4 0 0 1 4-4Z"
                    fill="currentColor"
                />
                <path
                    d="M22 2.5v8a2 2 0 0 0 2 2h7"
                    stroke="#fff"
                    strokeWidth="2"
                />
                <path
                    d="M10 18h15M10 24h15M10 30h9"
                    stroke="#fff"
                    strokeWidth="2.3"
                    strokeLinecap="round"
                />
            </svg>
        </span>
    );
}

export default function SiteNav() {
    const [menuOpen, setMenuOpen] = useState(false);
    const { pathname } = useLocation();
    const { user } = useAuth();

    const isHome = pathname === "/";
    const homeHref = isHome ? "#home" : "/";
    const sectionHref = (section) => isHome ? `#${section}` : `/#${section}`;

    function closeMenu() {
        setMenuOpen(false);
    }

    return (
        <header className="site-nav-wrap">
            <nav className="site-nav" aria-label="Main navigation">
                <Link to="/" className="site-brand" onClick={closeMenu}>
                    <BrandSymbol />
                    <span>Brief<span>Ready</span></span>
                </Link>

                <button
                    className="mobile-menu-toggle"
                    type="button"
                    aria-label={menuOpen ? "Close menu" : "Open menu"}
                    aria-expanded={menuOpen}
                    aria-controls="site-nav-links"
                    onClick={() => setMenuOpen((open) => !open)}
                >
                    <i
                        className={`bi ${menuOpen ? "bi-x-lg" : "bi-list"}`}
                        aria-hidden="true"
                    />
                </button>

                <div
                    id="site-nav-links"
                    className={`site-nav-links${menuOpen ? " is-open" : ""}`}
                >
                    <a
                        className={isHome ? "current" : ""}
                        href={homeHref}
                        onClick={closeMenu}
                    >
                        Home
                    </a>
                    <a href={sectionHref("about")} onClick={closeMenu}>About</a>
                    <a href={sectionHref("faq")} onClick={closeMenu}>FAQ</a>
                    <a href={sectionHref("feedback")} onClick={closeMenu}>
                        Feedback
                    </a>
                </div>

                {user && <AccountProfile />}

                {user === null && (
                    <div className="site-auth-links">
                        <Link to="/login?role=developer" onClick={closeMenu}>
                            Developer Login
                        </Link>
                        <Link to="/login?role=client" onClick={closeMenu}>
                            Client Login
                        </Link>
                    </div>
                )}
            </nav>
        </header>
    );
}