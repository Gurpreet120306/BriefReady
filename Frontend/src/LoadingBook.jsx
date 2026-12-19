import "./LoadingBook.css";

export function BookFlipIcon() {
    return (
        <svg className="loading-book-icon" viewBox="0 0 40 32" fill="none" aria-hidden="true">
            <path d="M20 8C15 4 9 4 4 6V25C10 23 15 24 20 28C25 24 30 23 36 25V6C31 4 25 4 20 8Z" />
            <path d="M20 8V28M8 10Q13 9 17 12M8 15Q13 14 17 17M23 12Q27 9 32 10M23 17Q27 14 32 15" />
            <path className="loading-book-page" d="M20 8Q27 3 35 5V23Q27 22 20 28Z" />
        </svg>
    );
}

export default function LoadingBook({ children = "Loading…", className = "", inline = false }) {
    return (
        <p className={`loading-book${inline ? " loading-book-inline" : ""}${className ? ` ${className}` : ""}`} role="status">
            <BookFlipIcon />
            <span>{children}</span>
        </p>
    );
}
