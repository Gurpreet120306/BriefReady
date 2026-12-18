import "./DeleteButton.css";

export default function DeleteButton({ label, reveal = false, caption = "Remove", className = "", ...buttonProps }) {
    return <button type="button" className={`delete-button${reveal ? " delete-button-reveal" : ""} ${className}`.trim()}
        aria-label={label} title={label} {...buttonProps}>
        <i className="bi bi-trash3" aria-hidden="true" />
        {reveal && <span className="delete-button-caption" aria-hidden="true"><span>{caption}</span></span>}
    </button>;
}
