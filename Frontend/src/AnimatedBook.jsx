import { useEffect, useEffectEvent, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import "./AnimatedBook.css";

const defaultTiming = { cover: 390, opening: 680, page: 550 };
const phoneTouch = "(any-pointer: coarse) and ((max-width: 760px) or (max-height: 500px))";
const swipeDistance = 20;
const bookPanel = "M40 16c7-4 15-6 25-5a2 2 0 0 1 2 2v29c0 1.3-1 2.1-2.3 2C55 43 47 45 40 49Z";
const closedCover = "M44 8h22a3 3 0 0 1 3 3v32a3 3 0 0 1-3 3H44a4 4 0 0 1-4-4V12a4 4 0 0 1 4-4Z";
const sheetFrames = [
    "M40 16 C47 12 55 10 65 11 C66 11 67 12 67 13 L67 42 C67 44 66 44 65 44 C54 43 47 45 40 49 Z",
    "M40 16 C46 12 54 8 61 6 C63 5 65 6 64 9 L62 37 C62 39 61 40 59 40 C51 42 45 45 40 49 Z",
    "M40 16 C42 12 46 6 46 4 C47 3 48 4 48 6 L46 37 C45 39 44 40 43 42 C42 44 41 47 40 49 Z",
    "M40 16 C35 12 28 8 21 7 C19 6 17 7 18 10 L21 37 C21 39 22 40 24 41 C31 42 36 45 40 49 Z",
    "M40 16 C33 12 25 10 15 11 C14 11 13 12 13 13 L13 42 C13 44 14 44 15 44 C26 43 33 45 40 49 Z",
];
const creaseFrames = [
    "M62 15 Q63 28 62 40", "M58 10 Q60 24 56 36", "M43 7 Q43 22 43 36",
    "M23 12 Q22 26 27 38", "M18 15 Q17 28 18 40",
];

function PageLines({ pulse }) {
    return <g key={pulse} className="animated-book-lines" data-pulse={pulse > 0}>
        <path d="M46 23c2.8-1.3 5.9-2 9.3-2.3" />
        <path d="M46 29c4.2-2 9-3 15-3" />
        <path d="M46 34c4.2-2 9-3 15-3" />
        <path d="M46 39c3.1-1.5 6.7-2.4 10.7-2.8" />
    </g>;
}

function OpenPage({ pulse }) {
    return <>
        <path className="animated-book-open-cover" d="M40 18c8-4 17-6 27-5a4 4 0 0 1 4 4v27a4 4 0 0 1-4 4c-10-1-18 .2-27 4Z" />
        <path className="animated-book-page-block" d="M40 18c8-4 17-6 26-5a3 3 0 0 1 3 3v27a3 3 0 0 1-3 3c-9-1-18 .3-26 4Z" />
        <path className="animated-book-sheet" d={bookPanel} />
        <path className="animated-book-gutter-shade" d="M40 16l3-1.45v32.8L40 49Z" />
        <PageLines pulse={pulse} />
    </>;
}

function TurningPage({ direction = "left", duration, delay, pages, shuffle = false, onFinish }) {
    const leaf = useRef(null);
    const notifyFinished = useEffectEvent(() => onFinish?.());
    useLayoutEffect(() => {
        if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        const animations = leaf.current.querySelectorAll("animate");
        const phase = animations[0];
        const finish = () => notifyFinished();
        phase.addEventListener("endEvent", finish);
        for (const animation of animations) animation.beginElementAt?.(delay / 1000);
        return () => phase.removeEventListener("endEvent", finish);
    }, [delay]);

    const timing = {
        attributeName: "d", begin: "indefinite", dur: `${duration}ms`, repeatCount: pages, calcMode: "spline",
        keyTimes: "0; .23; .49; .74; 1", keySplines: ".36 0 .55 1; .36 0 .56 1; .35 0 .54 1; .22 .62 .36 1",
    };
    return <g ref={leaf} className={shuffle ? "animated-book-shuffle" : "animated-book-leaf"} data-direction={direction}
        transform={direction === "right" ? "translate(80 0) scale(-1 1)" : undefined} opacity="0">
        <animate {...timing} attributeName="opacity" values="0;1;1;0" keyTimes="0; .1; .89; 1"
            keySplines=".3 0 .66 1; 0 0 1 1; .34 0 .6 1" />
        <path className="animated-book-turning-sheet" d={sheetFrames[0]}>
            <animate {...timing} values={sheetFrames.join(";")} />
        </path>
        <path className="animated-book-crease" d={creaseFrames[0]}>
            <animate {...timing} values={creaseFrames.join(";")} />
        </path>
    </g>;
}

export default function AnimatedBook({ ref, composerActive, locked, onUnlock, timing = defaultTiming, zone = .18 }) {
    const [iconOpen, setIconOpen] = useState(false);
    const [clickedOpen, setClickedOpen] = useState(false);
    const [centered, setCentered] = useState(false);
    const [linePulse, setLinePulse] = useState(0);
    const [turn, setTurn] = useState(null);
    const button = useRef(null);
    const pageTimer = useRef(null);
    const queuedTurn = useRef(null);
    const gesture = useRef(null);
    const touchStart = useRef(null);
    const suppressTouchClick = useRef(false);
    const nextTurn = useRef(0);
    const bookClicks = useRef(0);
    const openingTime = timing.opening ?? defaultTiming.opening;
    const open = !locked && (composerActive || iconOpen || clickedOpen || Boolean(turn));

    function clearTurns() {
        window.clearTimeout(pageTimer.current);
        pageTimer.current = null;
        queuedTurn.current = null;
        touchStart.current = null;
        setClickedOpen(false);
        setLinePulse(0);
        setTurn(null);
    }

    function turnPages(direction, pages = 1, alreadyOpen = open) {
        if (locked) return;
        if (pageTimer.current !== null) {
            if (pages > 1 || !queuedTurn.current || queuedTurn.current.pages === 1) queuedTurn.current = { direction, pages };
            return;
        }
        const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const delay = reducedMotion ? 0 : alreadyOpen ? 45 : Math.round(openingTime * .48);
        const key = ++nextTurn.current;
        setTurn({ direction, pages, delay, key });
        const duration = reducedMotion ? timing.page : delay + timing.page * pages + 180;
        pageTimer.current = window.setTimeout(() => finishTurn(key), duration);
    }

    function finishTurn(key) {
        if (key !== nextTurn.current || pageTimer.current === null) return;
        window.clearTimeout(pageTimer.current);
        pageTimer.current = null;
        const next = queuedTurn.current;
        queuedTurn.current = null;
        if (next) turnPages(next.direction, next.pages, true);
        else setTurn(null);
    }

    useImperativeHandle(ref, () => ({ turnPages, clearTurns }));

    useEffect(() => () => window.clearTimeout(pageTimer.current), []);

    useEffect(() => {
        if (!clickedOpen) return;
        function closeFromOutside(event) {
            if (!button.current?.contains(event.target)) {
                setClickedOpen(false);
                setLinePulse(0);
            }
        }
        document.addEventListener("pointerdown", closeFromOutside);
        return () => document.removeEventListener("pointerdown", closeFromOutside);
    }, [clickedOpen]);

    function leaveBook(event) {
        if (event.pointerType !== "mouse") return;
        gesture.current = null;
        setIconOpen(false);
        setClickedOpen(false);
        setCentered(false);
        setLinePulse(0);
    }

    function movePointer(event) {
        if (event.pointerType !== "mouse" || locked) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        const x = (event.clientX - bounds.left) / bounds.width;
        const y = (event.clientY - bounds.top) / bounds.height;
        const inCenter = Math.abs(x - .5) < zone && Math.abs(y - .5) < zone;
        setCentered(inCenter);
        const previous = gesture.current;
        if (!previous) {
            gesture.current = { x, y, direction: null };
            return;
        }
        const dx = x - previous.x;
        const dy = y - previous.y;
        if (Math.max(Math.abs(dx), Math.abs(dy)) < zone / 2) return;
        const direction = Math.abs(dx) >= Math.abs(dy)
            ? (dx < 0 ? "left" : "right")
            : (dy < 0 ? "up" : "down");
        gesture.current = { x, y, direction };
        if (direction === previous.direction) return;
        if (direction === "up" || direction === "down") {
            setIconOpen(direction === "up");
            if (direction === "down") {
                setClickedOpen(false);
                setLinePulse(0);
                if (queuedTurn.current?.pages === 1) queuedTurn.current = null;
            }
        } else turnPages(direction);
    }

    function startTouch(event) {
        if (!event.isPrimary) return;
        suppressTouchClick.current = false;
        if (event.pointerType !== "touch" || !open || !window.matchMedia(phoneTouch).matches) return;

        touchStart.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
        event.currentTarget.setPointerCapture(event.pointerId);
    }

    function finishTouch(event) {
        const start = touchStart.current;
        if (start?.id !== event.pointerId) return;
        touchStart.current = null;
        if (event.type !== "pointerup" || locked) return;

        const dx = event.clientX - start.x;
        const dy = event.clientY - start.y;
        if (Math.max(Math.abs(dx), Math.abs(dy)) < swipeDistance) return;
        suppressTouchClick.current = true;
        if (Math.abs(dx) > Math.abs(dy)) {
            setClickedOpen(true);
            turnPages(dx < 0 ? "left" : "right", 1, true);
        }
    }

    function clickBook(event) {
        if (event.detail > 0 && suppressTouchClick.current) {
            suppressTouchClick.current = false;
            return;
        }
        if (locked) return;
        if (onUnlock && ++bookClicks.current === 5) {
            bookClicks.current = 0;
            onUnlock(event.currentTarget);
            return;
        }
        setClickedOpen(true);
        if (open) setLinePulse((current) => current + 1);
    }

    function handleBookKeys(event) {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        if (!event.repeat) turnPages(event.key === "ArrowLeft" ? "left" : "right");
    }

    return <button ref={button} type="button" className="animated-book" aria-label={open ? "Animate book lines" : "Open book"}
        aria-keyshortcuts="ArrowLeft ArrowRight"
        disabled={locked} data-open={open} data-locked={locked} data-centered={open && centered} data-turning={Boolean(turn)}
        data-lines-active={linePulse > 0}
        style={{
            "--book-cover-time": `${timing.cover}ms`,
            "--book-opening-time": `${openingTime}ms`,
        }}
        onPointerEnter={(event) => { if (event.pointerType === "mouse" && !locked) setIconOpen(true); }}
        onPointerDown={startTouch} onPointerUp={finishTouch} onPointerCancel={finishTouch} onLostPointerCapture={finishTouch}
        onPointerMove={movePointer} onPointerLeave={leaveBook} onClick={clickBook} onKeyDown={handleBookKeys}
        onBlur={() => { setClickedOpen(false); setLinePulse(0); }}>
        <svg className="animated-book-art" viewBox="0 0 80 56" aria-hidden="true">
            <g className="animated-book-position">
                <g className="animated-book-rest">
                    <OpenPage pulse={linePulse} />
                </g>
                <g className="animated-book-closed-pages">
                    <path d="M44 13h24a4 4 0 0 1 4 4v29a5 5 0 0 1-5 5H44a4 4 0 0 1-4-4V17a4 4 0 0 1 4-4Z" />
                    <path className="animated-book-edge" d="M44 48h23a2 2 0 0 0 2-2M44 46h22" />
                </g>
                <g className="animated-book-fold">
                    <g className="animated-book-closed-face">
                        <path className="animated-book-cover" d={closedCover} />
                        <path className="animated-book-binding" d="M44 8h2v38h-2a4 4 0 0 1-4-4V12a4 4 0 0 1 4-4Z" />
                        <path className="animated-book-cover-mark" d="M46 10v34m5-24h13v11H51Zm3 4h7m-7 3h5" />
                        <path className="animated-book-bookmark" d="M56 8h5v8l-2.5-1.8L56 16Z" />
                    </g>
                    <g className="animated-book-open-face">
                        <OpenPage pulse={linePulse} />
                    </g>
                </g>
                <path className="animated-book-gutter" d="M40 17v31" />
                <path className="animated-book-ink" pathLength="1" d="M40 19v25" />
                {open && <TurningPage shuffle delay={openingTime} duration={420} pages={1} />}
                {open && turn && <TurningPage key={turn.key} direction={turn.direction} delay={turn.delay} duration={timing.page}
                    pages={turn.pages} onFinish={() => finishTurn(turn.key)} />}
                <g className="animated-book-strap">
                    <path className="animated-book-strap-band" d="M72 28H61a4.5 4.5 0 0 0 0 9H72Z" />
                    <path className="animated-book-strap-seam" d="M64 30h5m-5 5h5" />
                    <circle className="animated-book-clasp" cx="61" cy="32.5" r="2.4" />
                    <circle className="animated-book-clasp-pin" cx="61" cy="32.5" r=".7" />
                </g>
            </g>
        </svg>
    </button>;
}
