import "./AnimatedError.css";

export default function AnimatedError({ message }) {
    if (!message) return null;
    return <div className="animated-error">
        <div className="animated-error-inner">
            <p role="alert">
                <i className="bi bi-exclamation-circle-fill" aria-hidden="true" />
                <span>{message}</span>
            </p>
        </div>
    </div>;
}
