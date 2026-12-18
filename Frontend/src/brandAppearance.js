const originalArt = "/brand-02a.png";
let mark;
let appliedColors;
let brandArt = originalArt;
const listeners = new Set();

export function readBrandArt() {
    return brandArt;
}

export function subscribeBrandArt(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

function applyBrandArt(icon, art) {
    brandArt = art;
    icon.setAttribute("href", art);
    for (const listener of listeners) listener();
}

export function updateBrandAppearance() {
    const root = document.documentElement;
    const icon = document.getElementById("app-icon");
    if (!icon) return;

    if (root.dataset.theme !== "dark" && (!root.dataset.palette || root.dataset.palette === "original")) {
        if (appliedColors) {
            appliedColors = undefined;
            applyBrandArt(icon, originalArt);
        }
        return;
    }

    if (!mark) {
        mark = new Image();
        mark.addEventListener("load", updateBrandAppearance, { once: true });
        mark.src = originalArt;
    }
    if (!mark.naturalWidth) return;

    const { color: ink, backgroundColor: accent } = getComputedStyle(icon);
    const colors = `${ink}/${accent}`;
    if (appliedColors === colors) return;

    const canvas = document.createElement("canvas");
    canvas.width = 192;
    canvas.height = Math.round(canvas.width * mark.naturalHeight / mark.naturalWidth);
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return;

    context.fillStyle = ink;
    context.fillRect(0, 0, 1, 1);
    context.fillStyle = accent;
    context.fillRect(1, 0, 1, 1);
    const swatches = context.getImageData(0, 0, 2, 1).data;
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(mark, 0, 0, canvas.width, canvas.height);
    const frame = context.getImageData(0, 0, canvas.width, canvas.height);
    const pixels = frame.data;
    for (let index = 0; index < pixels.length; index += 4) {
        // The source mark uses dark ink on the left and red on the right. Keep its alpha and shading.
        const tint = Math.min(1, Math.max(0, (pixels[index] - 55) / 92));
        for (let channel = 0; channel < 3; channel++) {
            pixels[index + channel] = swatches[channel] + (swatches[channel + 4] - swatches[channel]) * tint;
        }
    }
    context.putImageData(frame, 0, 0);

    appliedColors = colors;
    applyBrandArt(icon, canvas.toDataURL("image/png"));
}
