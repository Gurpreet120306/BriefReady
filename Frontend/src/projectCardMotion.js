let returnMotion;

export function captureProjectCard(surface, title) {
    if (!surface || !title || typeof title.animate !== "function"
        || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return null;

    const surfaceBounds = surface.getBoundingClientRect();
    const titleBounds = title.getBoundingClientRect();
    const titleSize = Number.parseFloat(getComputedStyle(title).fontSize) * (title.currentCSSZoom || 1);
    if (!surfaceBounds.width || !surfaceBounds.height || !titleBounds.width || !titleSize
        || surfaceBounds.bottom <= 0 || surfaceBounds.top >= window.innerHeight) return null;

    return {
        surface: {
            left: surfaceBounds.left,
            top: Math.max(surfaceBounds.top, 0),
            width: surfaceBounds.width,
            height: Math.min(surfaceBounds.bottom, window.innerHeight) - Math.max(surfaceBounds.top, 0),
        },
        title: { left: titleBounds.left, top: titleBounds.top, size: titleSize },
    };
}

export function rememberProjectCardReturn(motion) {
    returnMotion = motion;
}

export function getProjectCardReturn(libraryKey) {
    return returnMotion?.libraryKey === libraryKey ? returnMotion : null;
}

export function playProjectCardMotion(from, surface, title) {
    const to = captureProjectCard(surface, title);
    if (!from || !to) return;

    const outline = document.createElement("div");
    outline.className = "project-card-motion";
    outline.setAttribute("aria-hidden", "true");
    document.body.append(outline);
    const zoom = outline.currentCSSZoom || 1;
    const position = ({ left, top, width, height }) => ({
        left: `${left / zoom}px`, top: `${top / zoom}px`,
        width: `${width / zoom}px`, height: `${height / zoom}px`,
    });
    const options = { duration: 440, easing: "cubic-bezier(.22, 1, .36, 1)" };
    const expansion = outline.animate([
        { ...position(from.surface), opacity: 1 },
        { ...position(to.surface), opacity: 0 },
    ], options);
    const titleZoom = title.currentCSSZoom || 1;
    const x = (from.title.left - to.title.left) / titleZoom;
    const y = (from.title.top - to.title.top) / titleZoom;
    const scale = from.title.size / to.title.size;
    const heading = title.animate([
        { transformOrigin: "top left", transform: `translate(${x}px, ${y}px) scale(${scale})` },
        { transformOrigin: "top left", transform: "none" },
    ], options);

    function stop() {
        expansion.cancel();
        heading.cancel();
        outline.remove();
    }
    expansion.onfinish = () => outline.remove();
    return stop;
}
