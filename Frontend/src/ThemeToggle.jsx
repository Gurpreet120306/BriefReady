import { useSyncExternalStore } from "react";
import { animateAppearance, changeTheme, palettes, readPalette, readTheme, savePalette, subscribeTheme } from "./theme";

function currentTheme() {
    return document.documentElement.dataset.theme || readTheme();
}

export default function ThemeToggle({ compact = false }) {
    const theme = useSyncExternalStore(subscribeTheme, currentTheme, () => "light");

    function toggleTheme(event) {
        const next = theme === "dark" ? "light" : "dark";
        const icon = event.currentTarget.querySelector(".account-theme-icon");
        changeTheme(next, icon ?? event.currentTarget);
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

const appearanceOptions = [
    ["light", "Light", "sun"],
    ["dark", "Dark", "moon-stars"],
    ["system", "System", "display"],
];

function themePreference() {
    return document.documentElement.dataset.themePreference || readTheme();
}

export function ThemeChoices() {
    const preference = useSyncExternalStore(subscribeTheme, themePreference, () => "light");
    return <div className="account-appearance" role="group" aria-label="Appearance">
        {appearanceOptions.map(([value, label, icon]) => (
            <button type="button" key={value} aria-pressed={preference === value} onClick={(event) => {
                if (value !== preference) changeTheme(value, event.currentTarget);
            }}>
                <i className={`bi bi-${icon}`} aria-hidden="true" />{label}
            </button>
        ))}
    </div>;
}

function currentPalette() {
    return document.documentElement.dataset.palette || readPalette();
}

function switchPalette(value, origin) {
    if (value !== currentPalette()) animateAppearance(origin, "palette", () => savePalette(value));
}

export function PaletteChoices() {
    const palette = useSyncExternalStore(subscribeTheme, currentPalette, () => "original");
    return <div className="palette-choices" role="group" aria-label="Color theme">
        {palettes.map(([value, label, icon]) => (
            <button type="button" className="palette-choice" data-palette-preview={value} key={value}
                aria-pressed={palette === value} onClick={(event) => switchPalette(value, event.currentTarget)}>
                <span className="palette-choice-preview" aria-hidden="true">
                    <span className="palette-preview-sidebar"><i /><i /><i /></span>
                    <span className="palette-preview-content">
                        <i className={`bi bi-${icon} palette-preview-icon`} />
                    </span>
                </span>
                <span className="palette-choice-label">{label}
                    {palette === value && <i className="bi bi-check-circle-fill" aria-hidden="true" />}
                </span>
            </button>
        ))}
    </div>;
}
