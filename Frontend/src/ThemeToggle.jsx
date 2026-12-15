import { useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { readTheme, saveTheme, subscribeTheme } from "./theme";

function currentTheme() {
    return document.documentElement.dataset.theme || readTheme();
}

export default function ThemeToggle({ compact = false }) {
    const theme = useSyncExternalStore(subscribeTheme, currentTheme);

    function toggleTheme(event) {
        const next = theme === "dark" ? "light" : "dark";
        const update = () => saveTheme(next);

        if (!document.startViewTransition ||
            window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
            update();
            return;
        }

        const icon = event.currentTarget.querySelector(".account-theme-icon");
        const bounds = icon.getBoundingClientRect();
        const root = document.documentElement;
        root.style.setProperty("--theme-origin-x", `${(bounds.left + bounds.width / 2) / window.innerWidth * 100}%`);
        root.style.setProperty("--theme-origin-y", `${(bounds.top + bounds.height / 2) / window.innerHeight * 100}%`);
        root.classList.add("theme-circle-transition");
        root.dataset.themeTransition = next;

        const transition = document.startViewTransition(() => flushSync(update));
        function clearOrigin() {
            if (root.dataset.themeTransition !== next) return;
            delete root.dataset.themeTransition;
            root.classList.remove("theme-circle-transition");
            root.style.removeProperty("--theme-origin-x");
            root.style.removeProperty("--theme-origin-y");
        }
        transition.finished.then(clearOrigin, clearOrigin);
    }

    return (
        <button type="button" className={compact ? "nav-theme-toggle" : "account-theme-toggle"}
            role="switch" aria-label="Dark mode" aria-checked={theme === "dark"} onClick={toggleTheme}>
            <span className="account-theme-icon" aria-hidden="true">
                <i className="bi bi-sun" />
                <i className="bi bi-moon-stars" />
            </span>
            {!compact && <>Dark mode<span className="account-theme-track" aria-hidden="true" /></>}
        </button>
    );
}
