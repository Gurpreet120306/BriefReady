import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { localPuzzleDate, makeDailyCrossword } from "./crosswordPuzzle";
import "./DailyCrossword.css";

function readAnswers(storageKey) {
    try {
        const value = JSON.parse(localStorage.getItem(storageKey));
        return value && typeof value === "object" ? value : {};
    } catch {
        return {};
    }
}

export default function DailyCrossword({ origin, onClose }) {
    const [date] = useState(localPuzzleDate);
    const puzzle = useMemo(() => makeDailyCrossword(date), [date]);
    const storageKey = `briefready:crossword:v1:${date}`;
    const [answers, setAnswers] = useState(() => readAnswers(storageKey));
    const [active, setActive] = useState(puzzle.entries[0].id);
    const [checked, setChecked] = useState(false);
    const dialog = useRef(null);
    const cover = useRef(null);
    const spread = useRef(null);
    const leftPage = useRef(null);
    const bookMotion = useRef(null);
    const inputs = useRef(new Map());
    const entry = puzzle.entries.find(({ id }) => id === active);
    const complete = puzzle.cells.every(({ key, letter }) => answers[key] === letter);
    const filled = puzzle.cells.filter(({ key }) => answers[key]).length;
    const incorrect = puzzle.cells.filter(({ key, letter }) => answers[key] && answers[key] !== letter).length;
    const dateLabel = new Intl.DateTimeFormat(undefined, { dateStyle: "long" }).format(new Date(`${date}T12:00:00`));

    useLayoutEffect(() => {
        const popup = dialog.current;
        const book = spread.current;
        popup.showModal();
        if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
            popup.dataset.visible = "true";
            popup.dataset.bookOpen = "true";
            return;
        }

        const icon = (origin.querySelector("svg") ?? origin).getBoundingClientRect();
        const page = book.getBoundingClientRect();
        const facingPages = window.matchMedia("(min-width: 681px)").matches;
        const coverWidth = facingPages ? page.width / 2 : page.width;
        const scale = Math.min(icon.width / coverWidth, icon.height / page.height);
        const coverOffset = facingPages ? page.width * scale / 4 : 0;
        const x = icon.left + icon.width / 2 - page.left - page.width / 2 - coverOffset;
        const y = icon.top + icon.height / 2 - page.top - page.height / 2;
        const expansionDuration = 510;
        const grow = book.animate([
            { transform: `translate(${x}px, ${y}px) scale(${scale})`, opacity: 1, borderRadius: "34px" },
            { transform: "translate(0, 0) scale(1)", opacity: 1, borderRadius: "14px" },
        ], { duration: expansionDuration, easing: "cubic-bezier(.2,.72,.22,1)", fill: "both" });
        const coverTiming = { duration: 650, delay: expansionDuration, easing: "cubic-bezier(.38,.06,.19,1)", fill: "both" };
        const angles = Array.from({ length: 13 }, (_, index) => index * 15);
        // Project the turn onto the spread without negative scale, so text cannot mirror.
        const turn = cover.current.animate(angles.map((angle) => {
            const projection = Math.cos(angle * Math.PI / 180);
            const offset = Math.min(0, projection) * 100;
            return {
                transform: `translateX(${offset}%) scaleX(${Math.abs(projection)})`,
                opacity: 1,
                zIndex: angle <= 105 ? 3 : 0,
            };
        }), coverTiming);
        const reveal = facingPages ? book.animate([
            { clipPath: "inset(-40px -40px -40px 50%)" },
            { clipPath: "inset(-40px -40px -40px 50%)", offset: .37 },
            { clipPath: "inset(-40px -40px -40px -40px)", offset: .49 },
            { clipPath: "inset(-40px -40px -40px -40px)" },
        ], coverTiming) : null;
        const leafDelay = .09;
        const pageTurn = facingPages ? leftPage.current.animate(angles.map((angle, index) => {
            const projection = Math.cos(angle * Math.PI / 180);
            return {
                offset: index ? leafDelay + (1 - leafDelay) * index / (angles.length - 1) : 0,
                transform: `translateX(${Math.max(0, projection) * 100}%) scaleX(${Math.abs(projection)})`,
            };
        }), coverTiming) : null;
        // Explicitly switch faces at the edge, including when clipping flattens the 3D scene.
        const switchFace = (element, front) => element.animate([
            { visibility: front ? "visible" : "hidden", easing: "steps(1, end)" },
            { visibility: front ? "hidden" : "visible", offset: .5 },
            { visibility: front ? "hidden" : "visible" },
        ], coverTiming);
        const faces = [
            switchFace(cover.current.firstElementChild, true),
            switchFace(cover.current.lastElementChild, false),
        ];
        if (pageTurn) {
            const face = leftPage.current.firstElementChild;
            faces.push(face.animate([
                { visibility: "hidden", easing: "steps(1, end)" },
                { visibility: "visible", offset: .545 },
                { visibility: "visible" },
            ], coverTiming));
        }
        const frame = requestAnimationFrame(() => { popup.dataset.visible = "true"; });
        bookMotion.current = { grow, turn, reveal, pageTurn, faces, closing: false };
        turn.onfinish = () => { popup.dataset.bookOpen = "true"; };
        return () => {
            cancelAnimationFrame(frame);
            grow.cancel();
            bookMotion.current?.spineClose?.cancel();
            turn.cancel();
            reveal?.cancel();
            pageTurn?.cancel();
            faces.forEach((face) => face.cancel());
            bookMotion.current = null;
        };
    }, [origin]);

    function closeBook() {
        const popup = dialog.current;
        const motion = bookMotion.current;
        if (!motion || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
            popup.close();
            return;
        }
        if (motion.closing) return;
        motion.closing = true;
        popup.dataset.closing = "true";
        const shrink = () => {
            popup.dataset.shrinking = "true";
            for (const animation of [motion.turn, motion.pageTurn, ...motion.faces]) animation?.cancel();
            popup.dataset.visible = "false";
            motion.grow.onfinish = () => popup.close();
            if (!motion.grow.currentTime) popup.close();
            else {
                motion.grow.reverse();
                motion.grow.updatePlaybackRate(-1.12);
            }
        };
        const { delay, duration } = motion.turn.effect.getTiming();
        const elapsed = Number(motion.turn.currentTime) - delay;
        if (elapsed <= 0) {
            motion.turn.pause();
            motion.reveal?.pause();
            motion.pageTurn?.pause();
            motion.faces.forEach((face) => face.pause());
            shrink();
        } else {
            motion.reveal?.cancel();
            motion.turn.onfinish = shrink;
            const closingRate = -1.08;
            const playhead = Math.min(elapsed, duration);
            if (motion.pageTurn && playhead > duration * .55) {
                const openEdge = "inset(-40px -40px -40px -40px)";
                motion.spineClose = spread.current.animate([
                    { clipPath: openEdge },
                    { clipPath: openEdge, offset: .76 },
                    { clipPath: "inset(-40px -40px -40px 50%)" },
                ], { duration: playhead / Math.abs(closingRate), easing: "ease-in-out", fill: "both" });
            }
            const startTime = document.timeline.currentTime - playhead / closingRate;
            for (const animation of [motion.turn, motion.pageTurn, ...motion.faces]) {
                if (!animation) continue;
                animation.effect.updateTiming({ delay: 0 });
                animation.playbackRate = closingRate;
                animation.startTime = startTime;
            }
        }
    }

    function moveTo(cellKey, direction) {
        const next = puzzle.entries.find(({ keys, direction: axis }) => keys.includes(cellKey) && axis === direction)
            ?? puzzle.entries.find(({ keys }) => keys.includes(cellKey));
        inputs.current.get(cellKey)?.focus();
        if (next) setActive(next.id);
    }

    function enterLetters(cellKey, value) {
        const letters = value.toUpperCase().replace(/[^A-Z]/g, "");
        if (value && !letters) return;
        const keys = entry.keys.includes(cellKey) ? entry.keys : [cellKey];
        const index = keys.indexOf(cellKey);
        const next = { ...answers };
        if (letters) {
            keys.slice(index, index + letters.length).forEach((key, offset) => {
                next[key] = letters[offset];
            });
        } else {
            delete next[cellKey];
        }
        setAnswers(next);
        try {
            localStorage.setItem(storageKey, JSON.stringify(next));
        } catch {
            // Progress is still available for this game session.
        }
        if (letters) moveTo(keys[Math.min(index + letters.length, keys.length - 1)], entry.direction);
    }

    function handleCellKey(event, cell) {
        const arrows = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] };
        if (arrows[event.key]) {
            event.preventDefault();
            const [dy, dx] = arrows[event.key];
            const axis = dy ? "Down" : "Across";
            const neighbor = puzzle.cells.find(({ row, col }) => row === cell.row + dy && col === cell.col + dx);
            moveTo(neighbor?.key ?? cell.key, axis);
        } else if (event.key === "Backspace" && !answers[cell.key]) {
            const previous = entry.keys[entry.keys.indexOf(cell.key) - 1];
            if (previous) moveTo(previous, entry.direction);
        } else if (event.key === "Enter") {
            event.preventDefault();
            moveTo(cell.key, entry.direction === "Across" ? "Down" : "Across");
        }
    }

    return createPortal(
        <dialog ref={dialog} className="daily-crossword" aria-labelledby="daily-crossword-title"
            onCancel={(event) => {
                event.preventDefault();
                closeBook();
            }} onClose={onClose}>
            <header className="daily-crossword-header">
                <h2 id="daily-crossword-title">Daily crossword</h2>
                <time dateTime={date}>{dateLabel}</time>
                <button className="button button-secondary" type="button" onClick={closeBook}>
                    Close<span className="visually-hidden"> crossword</span>
                </button>
            </header>
            <div ref={spread} className="daily-crossword-spread">
                <div ref={cover} className="daily-crossword-turn" aria-hidden="true">
                    <span className="daily-crossword-turn-cover"><span>Daily crossword</span></span>
                    <span className="daily-crossword-turn-lining" />
                </div>
                <section ref={leftPage} className="daily-crossword-clues" aria-label="Crossword clues">
                    <div className="daily-crossword-clue-face">
                    {["Across", "Down"].map((direction) => <section key={direction}>
                        <h3>{direction}</h3>
                        <ul>{puzzle.entries.filter((item) => item.direction === direction).map((item) =>
                            <li key={item.id}>
                                <button type="button" aria-pressed={item.id === active} onClick={() => moveTo(item.keys[0], direction)}>
                                    <strong>{item.number}.</strong><span>{item.clue} ({item.keys.length})</span>
                                </button>
                            </li>
                        )}</ul>
                    </section>)}
                    </div>
                </section>
                <section className="daily-crossword-play" aria-label="Crossword puzzle">
                    <p className="daily-crossword-current">{entry.number} {entry.direction} · {entry.clue}</p>
                    <div className="daily-crossword-grid" aria-label="Crossword cells" role="group"
                        style={{ "--puzzle-cols": puzzle.cols, "--puzzle-rows": puzzle.rows }}>
                        {puzzle.cells.map((cell) => (
                            <label key={cell.key} className="daily-crossword-cell"
                                data-active={entry.keys.includes(cell.key)}
                                data-error={Boolean(checked && answers[cell.key] && answers[cell.key] !== cell.letter)}
                                style={{ gridRow: cell.row + 1, gridColumn: cell.col + 1 }}>
                                {cell.number && <span aria-hidden="true">{cell.number}</span>}
                                <input ref={(node) => {
                                    if (node) inputs.current.set(cell.key, node);
                                    else inputs.current.delete(cell.key);
                                }} aria-label={`Row ${cell.row + 1}, column ${cell.col + 1}${cell.number ? `, clue ${cell.number}` : ""}`}
                                    value={answers[cell.key] || ""} autoComplete="off" autoCapitalize="characters" spellCheck={false}
                                    onFocus={(event) => {
                                        event.currentTarget.select();
                                        if (!entry.keys.includes(cell.key)) moveTo(cell.key, entry.direction);
                                    }}
                                    onChange={(event) => enterLetters(cell.key, event.target.value)}
                                    onPaste={(event) => {
                                        event.preventDefault();
                                        enterLetters(cell.key, event.clipboardData.getData("text"));
                                    }}
                                    onKeyDown={(event) => handleCellKey(event, cell)} />
                            </label>
                        ))}
                    </div>
                    <div className="daily-crossword-actions">
                        <button type="button" className="button button-primary" disabled={!filled || complete}
                            onClick={() => setChecked(true)}>Check puzzle</button>
                        <span role="status">{complete ? "Puzzle solved!" : checked && incorrect ? `${incorrect} incorrect ${incorrect === 1 ? "letter" : "letters"} marked.` : `${filled} of ${puzzle.cells.length} squares filled`}</span>
                    </div>
                </section>
            </div>
        </dialog>,
        document.body,
    );
}
