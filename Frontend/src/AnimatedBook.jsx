import { useEffect, useImperativeHandle, useRef, useState } from "react";
import "./AnimatedBook.css";

const defaultTiming = { cover: 320, opening: 680, page: 340, doubleClick: 300 };
const bookPanel = "M40 16c7-4 15-6 25-5a2 2 0 0 1 2 2v29c0 1.3-1 2.1-2.3 2C55 43 47 45 40 49Z";
const pageLines = "M46 25c4-2 9-3 14-3m-14 9c3-1.4 6-2 10-2.5";

export default function AnimatedBook({ ref, composerActive, locked, timing = defaultTiming, zone = .18 }) {
    const [iconOpen, setIconOpen] = useState(false);
    const [centered, setCentered] = useState(false);
    const [turn, setTurn] = useState(null);
    const pageTimer = useRef(null);
    const queuedTurn = useRef(null);
    const clickTimer = useRef(null);
    const gesture = useRef(null);
    const previousClick = useRef(null);
    const nextTurn = useRef(0);
    const openingTime = timing.opening ?? defaultTiming.opening;
    const open = !locked && (composerActive || iconOpen || Boolean(turn));

    function clearTurns() {
        window.clearTimeout(pageTimer.current);
        window.clearTimeout(clickTimer.current);
        pageTimer.current = null;
        queuedTurn.current = null;
        previousClick.current = null;
        setTurn(null);
    }

    function turnPages(direction, pages = 1, alreadyOpen = open) {
        if (locked) return;
        if (pageTimer.current !== null) {
            if (pages > 1 || !queuedTurn.current || queuedTurn.current.pages === 1) queuedTurn.current = { direction, pages };
            return;
        }
        const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const delay = reducedMotion ? 0 : alreadyOpen ? 80 : openingTime * .55;
        setTurn({ direction, pages, delay, key: ++nextTurn.current });
        pageTimer.current = window.setTimeout(() => {
            pageTimer.current = null;
            const next = queuedTurn.current;
            queuedTurn.current = null;
            if (next) turnPages(next.direction, next.pages, true);
            else setTurn(null);
        }, reducedMotion ? timing.page : delay + timing.page * pages);
    }

    useImperativeHandle(ref, () => ({ turnPages, clearTurns }));

    useEffect(() => () => {
        window.clearTimeout(pageTimer.current);
        window.clearTimeout(clickTimer.current);
    }, []);

    function leaveBook() {
        gesture.current = null;
        setIconOpen(false);
        setCentered(false);
    }

    function movePointer(event) {
        if (event.pointerType !== "mouse" || locked) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        const x = (event.clientX - bounds.left) / bounds.width;
        const y = (event.clientY - bounds.top) / bounds.height;
        const inCenter = Math.abs(x - .5) < zone && Math.abs(y - .5) < zone;
        setCentered(inCenter);
        const previous = gesture.current;
        if (inCenter || !previous) {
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
            if (direction === "down" && queuedTurn.current?.pages === 1) queuedTurn.current = null;
        } else turnPages(direction);
    }

    function clickBook(event) {
        if (event.detail === 0) {
            turnPages(event.shiftKey ? "right" : "left", 3);
            return;
        }
        if (previousClick.current !== null && event.timeStamp - previousClick.current <= timing.doubleClick) {
            window.clearTimeout(clickTimer.current);
            previousClick.current = null;
            turnPages("right", 3);
            return;
        }
        previousClick.current = event.timeStamp;
        clickTimer.current = window.setTimeout(() => {
            previousClick.current = null;
            turnPages("left", 3);
        }, timing.doubleClick);
    }

    return <button type="button" className="animated-book" aria-label="Turn book pages"
        aria-keyshortcuts="Enter Space Shift+Enter Shift+Space" title="Click to turn left, double-click to turn right"
        disabled={locked} data-open={open} data-locked={locked} data-centered={open && centered} data-turning={Boolean(turn)}
        style={{
            "--book-cover-time": `${timing.cover}ms`,
            "--book-opening-time": `${openingTime}ms`,
            "--book-page-time": `${timing.page}ms`,
        }}
        onPointerEnter={(event) => { if (event.pointerType === "mouse" && !locked) setIconOpen(true); }}
        onPointerMove={movePointer} onPointerLeave={leaveBook} onClick={clickBook}>
        <svg className="animated-book-art" viewBox="0 0 80 56" aria-hidden="true">
            <g className="animated-book-position">
                <path className="animated-book-edge" d="M41 50c7-4 15-5 24-4a4 4 0 0 0 4-4" />
                <path className="animated-book-sheet" d={bookPanel} />
                <path className="animated-book-lines" d={pageLines} />
                <g className="animated-book-fold">
                    <path className="animated-book-cover" d={bookPanel} />
                    <path className="animated-book-cover-mark" d="M49 23c3-1 6-1.5 10-1.5" />
                    <path className="animated-book-lines animated-book-inside-lines" d={pageLines} />
                </g>
                <path className="animated-book-ink" pathLength="1" d="M40 19v25" />
                {open && <path className="animated-book-sheet animated-book-shuffle" d={bookPanel} />}
                {open && turn && <path key={turn.key} className="animated-book-sheet animated-book-leaf" data-direction={turn.direction}
                    style={{ "--book-turn-count": turn.pages, "--book-turn-delay": `${turn.delay}ms` }} d={bookPanel} />}
                <g className="animated-book-strap">
                    <path d="M67 26h-7a3 3 0 0 0 0 6h7" />
                    <circle cx="60" cy="29" r=".9" />
                </g>
            </g>
        </svg>
    </button>;
}
