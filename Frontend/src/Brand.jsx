import { Link } from "react-router-dom";

export default function Brand({ className = "", to = "/" }) {
    return (
        <Link to={to} className={`site-brand ${className}`} aria-label="BriefReady home">
            <span className="brand-symbol" aria-hidden="true"><i className="bi bi-file-earmark-check" aria-hidden="true" /></span>
            <span>Brief<span>Ready</span></span>
        </Link>
    );
}
