import { useMemo, useRef, useState } from "react";
import { BOARD_STAGES, boardColumns } from "./boardState";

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

export default function DeliverableBoard({
    items, keys, cards, optimized, saving, canChangeProgress = true, waitsForClientReview = false,
    onMove, onToggleComplete, onToggleCard, onRemove, onSubtasks,
}) {
    const draggedIndex = useRef(null);
    const [targetStage, setTargetStage] = useState("");
    const columns = useMemo(() => boardColumns(items, keys, cards, optimized), [items, keys, cards, optimized]);

    function endDrag() {
        draggedIndex.current = null;
        setTargetStage("");
    }

    return (
        <div className="deliverable-board" aria-label="Deliverable workflow board">
            {columns.map(({ stage, label, entries }) => {
                const listId = `board-lane-content-${stage}`;
                return (
                    <section
                        key={stage}
                        className={`paper-note board-lane board-lane-${stage}${targetStage === stage ? " is-drop-target" : ""}`}
                        aria-labelledby={`board-lane-${stage}`}
                        onDragOver={(event) => {
                            if (!canChangeProgress || draggedIndex.current === null || saving || (waitsForClientReview && stage === "done")) return;
                            event.preventDefault();
                            setTargetStage(stage);
                        }}
                        onDragLeave={(event) => {
                            if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setTargetStage("");
                        }}
                        onDrop={(event) => {
                            event.preventDefault();
                            if (canChangeProgress && draggedIndex.current !== null && !saving && (!waitsForClientReview || stage !== "done")) onMove(draggedIndex.current, stage);
                            endDrag();
                        }}
                    >
                        <header className="board-lane-heading">
                            <h3 id={`board-lane-${stage}`}>{label}</h3>
                            <span>{entries.length}</span>
                        </header>
                        <div className="board-lane-content" id={listId} tabIndex={entries.length ? 0 : undefined} aria-label={`${label} deliverables`} role="region">
                            {entries.length ? <ul className="board-lane-list">{entries.map(({ item, index, key, tasks, collapsed }) => (
                                <li
                                    className={`board-card${collapsed ? " is-collapsed" : ""}`}
                                    key={key}
                                    draggable={canChangeProgress && !saving && (!waitsForClientReview || stage !== "review")}
                                    onDragStart={(event) => {
                                        if (!canChangeProgress || saving || (waitsForClientReview && stage === "review")) {
                                            event.preventDefault();
                                            return;
                                        }
                                        draggedIndex.current = index;
                                        event.dataTransfer.effectAllowed = "move";
                                        event.dataTransfer.setData("text/plain", item.title);
                                    }}
                                    onDragEnd={endDrag}
                                >
                                    <div className="board-card-header">
                                        <div className="board-card-title">
                                            {canChangeProgress && !waitsForClientReview && <input type="checkbox" checked={Boolean(item.completed)} disabled={saving} onChange={() => onToggleComplete(index)} aria-label={`Mark ${item.title} ${item.completed ? "not done" : "done"}`} />}
                                            <strong title={item.title}>{item.title}</strong>
                                        </div>
                                        <div className="board-card-actions">
                                            <button
                                                type="button"
                                                className="row-action board-card-toggle"
                                                aria-controls={`board-card-details-${index}`}
                                                aria-expanded={!collapsed}
                                                aria-label={`${collapsed ? "Expand" : "Collapse"} ${item.title}`}
                                                onClick={() => onToggleCard(key, !collapsed)}
                                            >
                                                <i className={`bi ${collapsed ? "bi-chevron-down" : "bi-chevron-up"}`} aria-hidden="true" />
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
                                    <div className="board-card-details" id={`board-card-details-${index}`} hidden={collapsed}>
                                        <span className={`board-scope${item.status === "confirmed" ? " is-confirmed" : ""}`}>{item.status === "confirmed" ? "Confirmed" : "Suggested"}</span>
                                        {canChangeProgress && <><label className="board-move">
                                            <span>Move to</span>
                                            <select aria-label={`Workflow status for ${item.title}`} value={stage} disabled={saving || (waitsForClientReview && stage === "review")} onChange={(event) => onMove(index, event.target.value)}>
                                                {BOARD_STAGES.map(([value, text]) => <option value={value} key={value} disabled={waitsForClientReview && value === "done"}>{text}</option>)}
                                            </select>
                                        </label>
                                        {onSubtasks && <Subtasks item={item} tasks={tasks} onChange={(tasks) => onSubtasks(key, tasks)} />}</>}
                                        {item.review_feedback && <p style={{ whiteSpace: "pre-wrap" }}>Client feedback: {item.review_feedback}</p>}
                                    </div>
                                </li>
                            ))}</ul> : <p className="empty-state board-lane-empty">No deliverables</p>}
                        </div>
                    </section>
                );
            })}
        </div>
    );
}
