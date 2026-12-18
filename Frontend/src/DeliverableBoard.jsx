import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { boardColumns, nextDeveloperStage, stageFor, workflowStageIcons } from "./boardState";
import { PriorityBadge, PriorityMenu, WorkflowStatusMenu } from "./DeliverableMenus";

function CardSummary({ item, tasks, progress, statusMenu }) {
    const finished = tasks.filter(({ completed }) => completed).length;
    const percentage = item.completed ? 100 : Math.round(progress * 100);
    return (
        <div className="board-card-summary">
            {statusMenu}
            <div className="board-card-stats">
                <span><i className="board-progress-ring" style={{ "--card-progress": `${percentage}%` }} aria-hidden="true" />{percentage}%<span className="visually-hidden"> complete</span></span>
                <span><i className="bi bi-list-check" aria-hidden="true" />{tasks.length ? `${finished}/${tasks.length} subtasks` : "No subtasks"}</span>
            </div>
        </div>
    );
}

function Subtasks({ item, tasks, onChange }) {
    const [title, setTitle] = useState("");
    const completed = tasks.filter((task) => task.completed).length;

    function addSubtask(event) {
        event.preventDefault();
        const name = title.trim();
        if (!name) return;
        onChange([...tasks, { id: `${Date.now()}-${Math.random()}`, title: name, completed: false }]);
        setTitle("");
    }

    return (
        <>
            <div className="board-subtask-progress">
                <span>{tasks.length ? `${completed} of ${tasks.length} subtasks` : "0 subtasks"}</span>
                <progress value={completed} max={tasks.length || 1} aria-label={`Subtask progress for ${item.title}`} />
            </div>
            <details className="board-subtasks">
                <summary>{tasks.length ? "Manage subtasks" : "Add subtasks"}</summary>
                {tasks.length > 0 && <ul>{tasks.map((task) => (
                    <li key={task.id}>
                        <label>
                            <input type="checkbox" checked={task.completed} onChange={() => onChange(tasks.map((entry) => entry.id === task.id ? { ...entry, completed: !entry.completed } : entry))} />
                            {task.title}
                        </label>
                        <button type="button" className="row-action" onClick={() => onChange(tasks.filter((entry) => entry.id !== task.id))} aria-label={`Remove subtask ${task.title}`}>
                            <i className="bi bi-x-lg" aria-hidden="true" />
                        </button>
                    </li>
                ))}</ul>}
                <form className="board-subtask-form" onSubmit={addSubtask}>
                    <input value={title} onChange={(event) => setTitle(event.target.value)} aria-label={`New subtask for ${item.title}`} placeholder="Subtask" />
                    <button type="submit" className="button button-secondary" disabled={!title.trim()}>Add</button>
                </form>
            </details>
        </>
    );
}

function measureCards(board) {
    return new Map(Array.from(board.querySelectorAll("[data-board-card]"), (card, order) => {
        let x = 0;
        let y = 0;
        for (let node = card; node && node !== board; node = node.offsetParent) {
            x += node.offsetLeft;
            y += node.offsetTop;
        }
        return [card.dataset.boardCard, { card, order, x, y, stage: card.dataset.stage }];
    }));
}

export default function DeliverableBoard({
    items, keys, cards, optimized, saving, canChangeProgress = true, waitsForClientReview = false,
    onMove, onToggleCard, onRemove, onSubtasks, onAdd, onPriorityChange, workflow = false,
}) {
    const boardId = useId();
    const board = useRef(null);
    const layout = useRef({ cards: new Map(), targetStage: "" });
    const animations = useRef(new Map());
    const focusedStatus = useRef(null);
    const draggedIndex = useRef(null);
    const [dragged, setDragged] = useState(null);
    const [targetStage, setTargetStage] = useState("");
    const columns = useMemo(() => boardColumns(items, keys, cards, optimized), [items, keys, cards, optimized]);

    useLayoutEffect(() => {
        if (!workflow || !board.current) return;
        const previous = layout.current;
        const next = measureCards(board.current);
        layout.current = { cards: next, targetStage };
        const previousCard = focusedStatus.current;
        if (previousCard && !saving) {
            const destination = next.get(previousCard.dataset.boardCard)?.card;
            if (destination && destination !== previousCard && document.activeElement === document.body) {
                destination.querySelector(".board-card-summary .deliverable-menu-trigger")?.focus({ preventScroll: true });
            }
            focusedStatus.current = null;
        }
        const changedOrder = previous.cards.size !== next.size || Array.from(next).some(([key, current]) => {
            const old = previous.cards.get(key);
            return old?.stage !== current.stage || old?.order !== current.order;
        });
        if (!changedOrder && previous.targetStage === targetStage) return;

        const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        for (const [key, current] of next) {
            const old = previous.cards.get(key);
            if (!old) continue;
            const { card, stage } = current;
            const moved = old.stage !== stage;
            const x = old.x - current.x;
            const y = old.y - current.y;
            const running = animations.current.get(key);
            if (running && (moved || x || y)) running.cancel();
            if (reduced || (!x && !y)) continue;

            const layer = moved ? { zIndex: 2 } : {};
            const duration = moved ? Math.min(620, 360 + Math.hypot(x, y) * .24) : 260;
            const animation = card.animate(
                [{ translate: `${x}px ${y}px`, ...layer }, { translate: "0 0", ...layer }],
                { duration, easing: "cubic-bezier(.22,.72,.22,1)" },
            );
            animations.current.set(key, animation);
            function clearAnimation() {
                if (animations.current.get(key) === animation) animations.current.delete(key);
            }
            animation.onfinish = clearAnimation;
            animation.oncancel = clearAnimation;
        }
    }, [columns, saving, targetStage, workflow]);

    function rememberPositions() {
        if (workflow) layout.current.cards = measureCards(board.current);
    }

    function changeStatus(index, stage) {
        if (workflow) {
            focusedStatus.current = document.activeElement?.closest(".board-card");
            rememberPositions();
        }
        onMove(index, stage);
    }

    function canDropIn(stage) {
        if (!canChangeProgress || draggedIndex.current === null || saving) return false;
        if (!waitsForClientReview) return true;
        const index = draggedIndex.current;
        return stage === nextDeveloperStage(stageFor(items[index], cards[keys[index]]));
    }

    function endDrag() {
        draggedIndex.current = null;
        setDragged(null);
        setTargetStage("");
    }

    return (
        <div ref={board} className={`deliverable-board${workflow ? " workflow-board" : ""}`} aria-label="Deliverable workflow board">
            {columns.map(({ stage, label, entries }) => {
                const listId = `${boardId}-lane-content-${stage}`;
                const headingId = `${boardId}-lane-${stage}`;
                return (
                    <section
                        key={stage}
                        className={`paper-note board-lane board-lane-${stage}${targetStage === stage ? " is-drop-target" : ""}`}
                        aria-labelledby={headingId}
                        onDragOver={(event) => {
                            if (!canDropIn(stage)) return;
                            event.preventDefault();
                            event.dataTransfer.dropEffect = "move";
                            setTargetStage(stage);
                        }}
                        onDragLeave={(event) => {
                            if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setTargetStage("");
                        }}
                        onDrop={(event) => {
                            event.preventDefault();
                            if (canDropIn(stage)) onMove(draggedIndex.current, stage);
                            endDrag();
                        }}
                    >
                        <header className="board-lane-heading">
                            {workflow && <i className={`bi bi-${workflowStageIcons[stage]}`} aria-hidden="true" />}
                            <h3 id={headingId}>{label}</h3>
                            <span>{entries.length}</span>
                        </header>
                        <div className="board-lane-content" id={listId} tabIndex={entries.length ? 0 : undefined} aria-label={`${label} deliverables`} role="region">
                            {entries.length || workflow && dragged && targetStage === stage && dragged.stage !== stage
                                ? <ul className="board-lane-list">{entries.map(({ item, index, key, tasks, progress, collapsed }) => (
                                <li
                                    className={`board-card${collapsed ? " is-collapsed" : ""}${dragged?.key === key ? " is-dragging" : ""}`}
                                    key={key} data-board-card={key} data-stage={stage}
                                    draggable={canChangeProgress && !saving && (!waitsForClientReview || Boolean(nextDeveloperStage(stage)))}
                                    onDragStart={(event) => {
                                        if (!canChangeProgress || saving || (waitsForClientReview && !nextDeveloperStage(stage))) {
                                            event.preventDefault();
                                            return;
                                        }
                                        draggedIndex.current = index;
                                        event.dataTransfer.effectAllowed = "move";
                                        event.dataTransfer.setData("text/plain", item.title);
                                        if (workflow) setDragged({ key, stage, height: event.currentTarget.offsetHeight });
                                    }}
                                    onDragEnd={endDrag}
                                >
                                    {(workflow || onPriorityChange) && <div className="board-card-meta">
                                        {workflow && <span className={`board-scope${item.status === "confirmed" ? " is-confirmed" : ""}`}>
                                            <i className="bi bi-flag" aria-hidden="true" /> {item.status === "confirmed" ? "Confirmed scope" : "Suggested scope"}
                                        </span>}
                                        {onPriorityChange ? <PriorityMenu item={item} disabled={saving}
                                            onSelect={(priority) => onPriorityChange(index, priority)} />
                                            : <PriorityBadge priority={item.priority} />}
                                        {workflow && canChangeProgress && <i className="bi bi-grip-horizontal" aria-hidden="true" />}
                                    </div>}
                                    <div className="board-card-header">
                                        <div className="board-card-title">
                                            <strong title={item.title}>{item.title}</strong>
                                        </div>
                                        <div className="board-card-actions">
                                            <button
                                                type="button"
                                                className="row-action board-card-toggle"
                                                aria-controls={`${boardId}-details-${index}`}
                                                aria-expanded={!collapsed}
                                                aria-label={`${collapsed ? "Expand" : "Collapse"} ${item.title}`}
                                                onClick={() => onToggleCard(key, !collapsed)}
                                            >
                                                <i className="bi bi-chevron-down" aria-hidden="true" />
                                            </button>
                                            {onRemove && (canChangeProgress || stage === "todo") && <button
                                                type="button"
                                                className="row-action delete-row board-card-remove"
                                                disabled={saving}
                                                onClick={() => onRemove(index)}
                                                aria-label={`Remove ${item.title}`}
                                                title="Remove deliverable"
                                            >
                                                <i className="bi bi-trash3" aria-hidden="true" />
                                            </button>}
                                        </div>
                                    </div>
                                    {workflow && (item.description || item.source_quote) && <p className="board-card-description">{item.description || item.source_quote}</p>}
                                    <div className="board-card-bottom">
                                        {workflow && <CardSummary item={item} tasks={tasks} progress={progress}
                                            statusMenu={canChangeProgress && <WorkflowStatusMenu item={item} stage={stage}
                                                saving={saving} waitsForClientReview={waitsForClientReview}
                                                onSelect={(nextStage) => changeStatus(index, nextStage)} />} />}
                                        <div className="board-card-disclosure" id={`${boardId}-details-${index}`} inert={collapsed}>
                                            <div className="board-card-details-clip">
                                                <div className="board-card-details">
                                                    {!workflow && <span className={`board-scope${item.status === "confirmed" ? " is-confirmed" : ""}`}>{item.status === "confirmed" ? "Confirmed" : "Suggested"}</span>}
                                                    {!workflow && !onPriorityChange && <PriorityBadge priority={item.priority} />}
                                                    {!workflow && canChangeProgress && <WorkflowStatusMenu item={item} stage={stage}
                                                        saving={saving} waitsForClientReview={waitsForClientReview}
                                                        onSelect={(nextStage) => onMove(index, nextStage)} />}
                                                    {canChangeProgress && onSubtasks &&
                                                        <Subtasks item={item} tasks={tasks} onChange={(tasks) => onSubtasks(key, tasks)} />}
                                                    {item.review_feedback && <p style={{ whiteSpace: "pre-wrap" }}>Client feedback: {item.review_feedback}</p>}
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </li>
                            ))}
                                {workflow && dragged && targetStage === stage && dragged.stage !== stage &&
                                    <li className="board-drop-space" style={{ minBlockSize: dragged.height }} aria-hidden="true" />}
                            </ul> : <p className="empty-state board-lane-empty">No deliverables</p>}
                        </div>
                        {workflow && onAdd && stage === "todo" && <button className="board-lane-add" type="button" onClick={onAdd} disabled={saving}>
                            <i className="bi bi-plus-lg" aria-hidden="true" />Add deliverable
                        </button>}
                    </section>
                );
            })}
        </div>
    );
}
