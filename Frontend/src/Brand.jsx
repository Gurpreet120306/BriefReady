import { useSyncExternalStore } from "react";
import { Link } from "react-router-dom";
import { readBrandArt, subscribeBrandArt } from "./brandAppearance";

export default function Brand({ className = "", to = "/" }) {
    const art = useSyncExternalStore(subscribeBrandArt, readBrandArt);
    return (
        <Link to={to} className={`site-brand ${className}`} aria-label="BriefReady home">
            <img className="brand-symbol" src={art} alt="" width="33" height="33" />
            <span>Brief<span>Ready</span></span>
        </Link>
    );
}
