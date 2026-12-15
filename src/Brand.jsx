import { Link } from "react-router-dom";

export default function Brand({ className = "", to = "/" }) {
    return (
        <Link to={to} className={`site-brand ${className}`} aria-label="BriefReady home">
            <img className="brand-symbol" src="/brand-02a.png" alt="" width="33" height="33" />
            <span>Brief<span>Ready</span></span>
        </Link>
    );
}
