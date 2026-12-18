import { useEffect, useMemo, useRef, useState } from "react";
import { subscribeTheme } from "./theme";

const sections = [
    { id: "home", label: "Overview", x: 10 },
    { id: "about", label: "How it works", x: 10 },
    { id: "source-confirmed", label: "Confirmed scope", x: 22 },
    { id: "source-unclear", label: "Clarifications", x: 22 },
    { id: "source-missing", label: "Missing decisions", x: 22 },
    { id: "faq", label: "FAQ", x: 10 },
];
const rowHeight = 32;

function measureCurve(start, [first, second, end]) {
    let previous = start;
    let length = 0;
    for (let sample = 1; sample <= 40; sample++) {
        const t = sample / 40;
        const rest = 1 - t;
        const point = start.map((value, axis) => rest ** 3 * value + 3 * rest ** 2 * t * first[axis]
            + 3 * rest * t ** 2 * second[axis] + t ** 3 * end[axis]);
        length += Math.hypot(point[0] - previous[0], point[1] - previous[1]);
        previous = point;
    }
    return length;
}

function railLayout(height) {
    const step = (height - rowHeight) / (sections.length - 1);
    const first = [sections[0].x, rowHeight / 2];
    let path = `M ${first.join(" ")}`;
    const distances = [0];
    sections.slice(1).forEach(({ x }, index) => {
        const start = [sections[index].x, rowHeight / 2 + step * index];
        const end = [x, start[1] + step];
        const middle = [index % 2 ? 10 : 44, start[1] + step / 2];
        const shoulder = step * .24;
        const curves = [
            [[start[0], start[1] + shoulder], [middle[0], middle[1] - shoulder], middle],
            [[middle[0], middle[1] + shoulder], [end[0], end[1] - shoulder], end],
        ];
        path += curves.map((curve) => ` C ${curve.flat().join(" ")}`).join("");
        distances.push(distances[index] + measureCurve(start, curves[0]) + measureCurve(middle, curves[1]));
    });
    return { path, distances };
}

export default function HomeContents() {
    const [active, setActive] = useState(0);
    const [trackHeight, setTrackHeight] = useState(rowHeight * sections.length);
    const track = useRef(null);
    const canvas = useRef(null);
    const scrollProgress = useRef(0);
    const paintRail = useRef(null);
    const { path, distances } = useMemo(() => railLayout(trackHeight), [trackHeight]);

    useEffect(() => {
        const line = canvas.current;
        const markers = track.current.querySelectorAll(".home-contents-list li");
        const context = line.getContext("2d");
        if (!context) return;
        const route = new Path2D(path);
        const length = distances.at(-1);
        let layoutWidth = 0;

        function paint() {
            const filled = length * scrollProgress.current;
            markers.forEach((marker, index) => marker.toggleAttribute("data-passed", filled > 0 && filled >= distances[index]));
            if (!layoutWidth) return;
            context.clearRect(0, 0, layoutWidth, trackHeight);
            context.setLineDash([2, 6]);
            context.globalAlpha = .48;
            context.lineWidth = 2.5;
            context.stroke(route);
            if (!filled) return;

            // Use the same fraction of the path as the CSS motion path.
            context.setLineDash(filled < length ? [filled, length] : []);
            context.globalAlpha = 1;
            context.lineWidth = 3;
            context.stroke(route);
        }

        function refreshCanvas() {
            const { width, height } = line.getBoundingClientRect();
            layoutWidth = line.offsetWidth;
            if (!width || !height || !layoutWidth) return;
            const pixelRatio = window.devicePixelRatio || 1;
            line.width = Math.ceil(width * pixelRatio);
            line.height = Math.ceil(height * pixelRatio);
            context.setTransform(line.width / layoutWidth, 0, 0, line.height / trackHeight, 0, 0);
            context.strokeStyle = getComputedStyle(line).color;
            context.lineCap = "round";
            paint();
        }
        paintRail.current = paint;
        refreshCanvas();
        window.addEventListener("resize", refreshCanvas);
        const unsubscribe = subscribeTheme(refreshCanvas);
        return () => {
            paintRail.current = null;
            window.removeEventListener("resize", refreshCanvas);
            unsubscribe();
        };
    }, [distances, path, trackHeight]);

    useEffect(() => {
        const list = track.current;
        const observer = new ResizeObserver(([entry]) => {
            const height = entry.contentRect.height;
            if (height >= rowHeight * sections.length) setTrackHeight(height);
        });
        observer.observe(list);
        return () => observer.disconnect();
    }, []);

    useEffect(() => {
        const anchors = sections.map(({ id }) => document.getElementById(id));
        const rail = track.current;
        const scrollRoot = document.scrollingElement ?? document.documentElement;
        let frame;
        function update() {
            const scrollRange = scrollRoot.scrollHeight - scrollRoot.clientHeight;
            const progress = scrollRange > 0 ? Math.min(1, Math.max(0, scrollRoot.scrollTop / scrollRange)) : 0;
            rail.style.setProperty("--contents-scroll", `${progress * 100}%`);
            if (progress !== scrollProgress.current) {
                scrollProgress.current = progress;
                paintRail.current?.();
            }

            const readingLine = Math.min(176, window.innerHeight * .28);
            let current = 0;
            for (const [index, anchor] of anchors.entries()) {
                if (anchor && anchor.getBoundingClientRect().top <= readingLine) current = index;
            }
            if (scrollRange > 0 && scrollRange - scrollRoot.scrollTop <= 4) current = sections.length - 1;
            setActive(current);
        }
        function schedule() {
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(update);
        }
        const layout = new ResizeObserver(schedule);
        const main = anchors[0];
        if (main) layout.observe(main);
        update();
        window.addEventListener("scroll", schedule, { passive: true });
        window.addEventListener("resize", schedule);
        return () => {
            cancelAnimationFrame(frame);
            layout.disconnect();
            window.removeEventListener("scroll", schedule);
            window.removeEventListener("resize", schedule);
        };
    }, []);

    return <aside className="home-contents-column">
        <nav className="home-contents" aria-label="On this page">
            <span className="home-contents-title"><i className="bi bi-list" aria-hidden="true" /> On this page</span>
            <div ref={track} className="home-contents-track">
                <canvas ref={canvas} className="home-contents-trail" aria-hidden="true" />
                <ol className="home-contents-list" style={{ "--contents-row": `${rowHeight}px`, "--contents-count": sections.length }}>
                    {sections.map(({ id, label, x }, index) => (
                        <li key={id} style={{ "--contents-x": `${x}px` }}>
                            <a href={`#${id}`} aria-current={index === active ? "location" : undefined}><span>{label}</span></a>
                        </li>
                    ))}
                </ol>
                <span className="home-contents-marker" aria-hidden="true"
                    style={{ offsetPath: `path('${path}')` }} />
            </div>
        </nav>
    </aside>;
}
