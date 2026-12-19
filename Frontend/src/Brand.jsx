import { useState, useSyncExternalStore } from "react";
import { Link } from "react-router-dom";
import { originalBrandArt, readBrandArt, subscribeBrandArt } from "./brandAppearance";

export default function Brand({ className = "", to = "/" }) {
    const art = useSyncExternalStore(subscribeBrandArt, readBrandArt);
    const [failedArt, setFailedArt] = useState(null);
    const source = failedArt === art ? originalBrandArt : art;
    return (
        <Link to={to} className={`site-brand ${className}`} aria-label="BriefReady home">
            <img className="brand-symbol" src={source} alt="" width="33" height="33"
                onError={() => setFailedArt(art)} />
            <span>Brief<span>Ready</span></span>
        </Link>
    );
}
