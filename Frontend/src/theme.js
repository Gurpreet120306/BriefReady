import { flushSync } from "react-dom";
import { updateBrandAppearance } from "./brandAppearance";

const themeKey = "briefready-theme";
const paletteKey = "briefready-palette";
export const palettes = [
    ["original", "Original", "palette"],
    ["ocean", "Ocean", "water"],
    ["forest", "Forest", "tree"],
    ["plum", "Plum", "flower1"],
    ["aurora", "Aurora", "stars"],
    ["dusk", "Dusk", "sunset"],
    ["honey", "Honey", "hexagon"],
    ["clay", "Clay", "layers"],
];
let appearanceTransition;
let themeChange = 0;
const themeEvent = "briefready:theme";
const systemQuery = "(prefers-color-scheme: dark)";

export function readTheme() {
    try {
        const value = localStorage.getItem(themeKey);
        return value === "dark" || value === "system" ? value : "light";
    } catch {
        return "light";
    }
}

function resolveTheme(theme) {
    if (theme !== "system") return theme;
    return window.matchMedia(systemQuery).matches ? "dark" : "light";
}

export function applyTheme(theme) {
    const root = document.documentElement;
    root.dataset.themePreference = theme;
    root.dataset.theme = resolveTheme(theme);
    updateBrandAppearance();
}

export function changeTheme(theme, origin) {
    const request = ++themeChange;
    const direction = resolveTheme(theme);
    function update() {
        if (request !== themeChange) return;
        applyTheme(theme);
        try {
            localStorage.setItem(themeKey, theme);
        } catch {
            // The current page can still use the selected theme.
        }
        window.dispatchEvent(new Event(themeEvent));
    }

    if (document.documentElement.dataset.theme === direction) {
        update();
    } else {
        animateAppearance(origin, direction, update);
    }
}

export function subscribeTheme(listener) {
    window.addEventListener(themeEvent, listener);
    return () => window.removeEventListener(themeEvent, listener);
}

export function followSystemTheme() {
    window.matchMedia(systemQuery).addEventListener("change", () => {
        if (document.documentElement.dataset.themePreference === "system") {
            changeTheme("system");
        }
    });
}

export function readPalette() {
    try {
        const value = localStorage.getItem(paletteKey);
        return palettes.some(([name]) => name === value) ? value : "original";
    } catch {
        return "original";
    }
}

export function applyPalette(palette) {
    document.documentElement.dataset.palette = palette;
    updateBrandAppearance();
}

export function savePalette(palette) {
    if (!palettes.some(([name]) => name === palette)) return;
    applyPalette(palette);
    try {
        localStorage.setItem(paletteKey, palette);
    } catch {
        // The current page can still use the selected palette.
    }
    window.dispatchEvent(new Event(themeEvent));
}

const inkFrameCount = 9;

function inkOutline(x, y, width, height, time, useCurves, ripples) {
    const pointCount = useCurves ? 32 : 128;
    const reach = Math.hypot(Math.max(x, width - x), Math.max(y, height - y)) * 1.14;
    const spread = .5 - .5 * Math.cos(Math.PI * time);
    const flow = Math.sin(Math.PI * time);
    const points = Array.from({ length: pointCount }, (_, index) => {
        const angle = index * 2 * Math.PI / pointCount;
        const sine = Math.sin(angle);
        const ripple = ripples.reduce((edge, { frequency, strength, drift, phase }) =>
            edge + strength * Math.sin(angle * frequency + time * drift + phase), 0);
        const radius = (Math.min(time * 30, 3) + reach * spread) * (1 + flow * ripple);
        const drip = 1 + flow * .21 * Math.max(0, sine) ** 5;
        return [(x + radius * Math.cos(angle)) / width * 100, (y + radius * drip * sine) / height * 100];
    });
    const percentagePair = (point) => point.map((value) => `${value.toFixed(3)}%`).join(" ");
    if (!useCurves) {
        return `polygon(${points.map(percentagePair).join(", ")})`;
    }

    // Matching tangents on neighboring Bézier segments keep the spill edges rounded.
    const segments = points.map((point, index) => {
        const previous = points[(index + pointCount - 1) % pointCount];
        const next = points[(index + 1) % pointCount];
        const afterNext = points[(index + 2) % pointCount];
        const outgoing = point.map((value, axis) => value + (next[axis] - previous[axis]) / 6);
        const incoming = next.map((value, axis) => value - (afterNext[axis] - point[axis]) / 6);
        return `curve to ${percentagePair(next)} with ${percentagePair(outgoing)} / ${percentagePair(incoming)}`;
    });
    return `shape(from ${percentagePair(points[0])}, ${segments.join(", ")}, close)`;
}

export function animateAppearance(origin, direction, update) {
    if (!document.startViewTransition || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        update();
        return;
    }

    appearanceTransition?.skipTransition();
    const bounds = origin?.getBoundingClientRect();
    const root = document.documentElement;
    const width = window.innerWidth;
    const height = window.innerHeight;
    const x = bounds ? bounds.left + bounds.width / 2 : width / 2;
    const y = bounds ? bounds.top + bounds.height / 2 : height / 2;
    root.style.setProperty("--theme-origin-x", `${x / width * 100}%`);
    root.style.setProperty("--theme-origin-y", `${y / height * 100}%`);
    if (direction === "dark" || direction === "light") {
        const useCurves = window.CSS?.supports("clip-path", "shape(from 0% 0%, curve to 100% 100% with 0% 50% / 75% 100%, close)");
        const ripples = [[3, .17, 1.8], [5, .08, -2], [9, .025, 0]].map(([frequency, strength, drift]) => ({
            frequency,
            strength: strength * (.8 + Math.random() * .4),
            drift,
            phase: Math.random() * Math.PI * 2,
        }));
        for (let frame = 0; frame < inkFrameCount; frame++) {
            root.style.setProperty(`--ink-frame-${frame}`, inkOutline(x, y, width, height, frame / (inkFrameCount - 1), useCurves, ripples));
        }
    }
    root.classList.add("theme-circle-transition");
    root.dataset.themeTransition = direction;
    const transition = document.startViewTransition(() => flushSync(update));
    appearanceTransition = transition;

    function clearOrigin() {
        if (appearanceTransition !== transition) return;
        appearanceTransition = undefined;
        delete root.dataset.themeTransition;
        root.classList.remove("theme-circle-transition");
        root.style.removeProperty("--theme-origin-x");
        root.style.removeProperty("--theme-origin-y");
        for (let frame = 0; frame < inkFrameCount; frame++) root.style.removeProperty(`--ink-frame-${frame}`);
    }
    transition.finished.then(clearOrigin, clearOrigin);
}
