const themeKey = "briefready-theme";
const themeEvent = "briefready:theme";

export function readTheme() {
    try {
        return localStorage.getItem(themeKey) === "dark" ? "dark" : "light";
    } catch {
        return "light";
    }
}

export function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
}

export function saveTheme(theme) {
    applyTheme(theme);
    window.dispatchEvent(new Event(themeEvent));
    try {
        localStorage.setItem(themeKey, theme);
    } catch {
        // The current page can still use the selected theme.
    }
}

export function subscribeTheme(listener) {
    window.addEventListener(themeEvent, listener);
    return () => window.removeEventListener(themeEvent, listener);
}
