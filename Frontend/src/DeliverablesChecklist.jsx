import { useMemo, useState } from "react";
import DeliverableBoard from "./DeliverableBoard";
import { BOARD_STAGES, itemKeys, normalizedTitle, remapCards, stageFor } from "./boardState";
import "./DeliverableBoard.css";

export default function DeliverablesChecklist({
    data, briefId, boardState, saving, readOnly = false, canChangeProgress = true,
    saveInFlight, persistDeliverables, onStageChange, showNotice,
}) {
    const { board, setBoard, recommendations, deliverableTitles } = boardState;
    const deliverables = data.deliverables || [];
    const keys = useMemo(() => itemKeys(data.deliverables || []), [data.deliverables]);
    const cards = canChangeProgress ? board.cards : Object.fromEntries(keys.map((key) => [
        key, { ...board.cards[key], stage: data.delivery_stages?.[key] },
    ]));
    const disabled = saving || readOnly;
    const [checklistView, setChecklistView] = useState("list");
    const [adding, setAdding] = useState(false);
    const [newDeliverable, setNewDeliverable] = useState("");
    const [newEvidence, setNewEvidence] = useState("");
    const [editingIndex, setEditingIndex] = useState(-1);
    const [editValue, setEditValue] = useState("");
    const [editEvidence, setEditEvidence] = useState("");

    function updateBoardCard(key, updates) {
        setBoard((current) => ({
            ...current,
            cards: { ...current.cards, [key]: { ...current.cards[key], ...updates } },
        }));
    }

    function moveDeliverable(index, stage) {
        if (!canChangeProgress || disabled || saveInFlight.current) return;
        const item = deliverables[index];
        const key = keys[index];
        if (!item || stageFor(item, board.cards[key]) === stage) return;
        if (!BOARD_STAGES.some(([value]) => value === stage)) return;
        if (onStageChange) {
            onStageChange(index, stage);
            return;
        }
        const done = stage === "done";
        if (Boolean(item.completed) !== done) {
            const next = deliverables.map((entry, entryIndex) => entryIndex === index ? { ...entry, completed: done } : entry);
            persistDeliverables(next, undefined, () => { if (!done) updateBoardCard(key, { stage }); });
        } else if (!done) updateBoardCard(key, { stage });
    }

    function acceptRecommendation(title) {
        if (disabled || saveInFlight.current || deliverableTitles.has(normalizedTitle(title))) return;
        persistDeliverables(
            [...deliverables, { title, status: "needs_clarification", completed: false }],
        );
    }

    function toggleComplete(index) {
        if (!canChangeProgress || disabled || saveInFlight.current) return;
        const next = deliverables.map((item, itemIndex) => itemIndex === index ? { ...item, completed: !item.completed } : item);
        persistDeliverables(next);
    }

    function changeScope(index, status) {
        if (disabled || saveInFlight.current) return;
        const item = deliverables[index];
        const hasSourceEvidence = item.source_quote && data.original_request?.includes(item.source_quote);
        if (status === "confirmed" && briefId && data.version && !hasSourceEvidence) {
            showNotice("Add an exact phrase from the original request as evidence before confirming this item.", "error");
            return;
        }
        const next = deliverables.map((current, itemIndex) => itemIndex === index ? { ...current, status } : current);
        const nextRequirements = [...(data.confirmed_requirements || [])];
        const requirementIndex = nextRequirements.findIndex((requirement) => requirement.requirement === item.title);
        if (status === "confirmed" && requirementIndex < 0) nextRequirements.push({ requirement: item.title, source_quote: item.source_quote });
        if (status === "confirmed" && requirementIndex >= 0) nextRequirements[requirementIndex] = { requirement: item.title, source_quote: item.source_quote || nextRequirements[requirementIndex].source_quote };
        if (status !== "confirmed" && requirementIndex >= 0) nextRequirements.splice(requirementIndex, 1);
        persistDeliverables(next, nextRequirements);
    }

    function addDeliverable(event) {
        event.preventDefault();
        const title = newDeliverable.trim();
        if (!title || disabled || saveInFlight.current) return;
        const quote = newEvidence.trim();
        if (quote && !data.original_request?.includes(quote)) {
            showNotice("Source evidence must be an exact phrase from the original request.", "error");
            return;
        }
        persistDeliverables([...deliverables, { title, status: "needs_clarification", source_quote: quote || undefined, completed: false }]);
        setNewDeliverable("");
        setNewEvidence("");
        setAdding(false);
    }

    function saveDeliverableEdit(index) {
        const title = editValue.trim();
        if (!title || disabled || saveInFlight.current) return;
        const previousTitle = deliverables[index].title;
        const quote = editEvidence.trim();
        if (quote && !data.original_request?.includes(quote)) {
            showNotice("Source evidence must be an exact phrase from the original request.", "error");
            return;
        }
        const next = deliverables.map((item, itemIndex) => itemIndex === index ? { ...item, title, source_quote: quote || undefined } : item);
        const nextRequirements = (data.confirmed_requirements || []).map((requirement) => requirement.requirement === previousTitle && deliverables[index].status === "confirmed"
            ? { requirement: title, source_quote: quote || requirement.source_quote }
            : requirement);
        persistDeliverables(next, nextRequirements, () => {
            if (previousTitle !== title) {
                setBoard((current) => ({ ...current, cards: remapCards(current.cards, deliverables, next) }));
            }
        });
        setEditingIndex(-1);
        setEditValue("");
        setEditEvidence("");
    }

    function removeDeliverable(index) {
        if (disabled || saveInFlight.current) return;
        const item = deliverables[index];
        const removedId = data.delivery_ids?.[index];
        if (!canChangeProgress && (!removedId || stageFor(item, cards[keys[index]]) !== "todo")) return;
        if (!window.confirm(`Remove “${item.title}” from the checklist?`)) return;
        const next = deliverables.filter((_, itemIndex) => itemIndex !== index);
        const preserveRequirement = !canChangeProgress && (item.status !== "confirmed"
            || next.some((entry) => entry.title === item.title && entry.status === "confirmed"));
        const nextRequirements = (data.confirmed_requirements || []).filter((requirement) =>
            preserveRequirement || requirement.requirement !== item.title);
        persistDeliverables(next, nextRequirements, () => {
            setBoard((current) => ({ ...current, cards: remapCards(current.cards, deliverables, next, index) }));
        }, canChangeProgress ? undefined : removedId);
        setEditingIndex(-1);
    }

    const addForm = (
        <form className="add-deliverable-form" onSubmit={addDeliverable}>
            <div className="add-fields">
                <label htmlFor="new-deliverable">Deliverable name
                    <input id="new-deliverable" autoFocus value={newDeliverable} onChange={(event) => setNewDeliverable(event.target.value)} placeholder="For example, Product page" />
                </label>
                <label htmlFor="new-evidence">Source phrase
                    <input id="new-evidence" value={newEvidence} onChange={(event) => setNewEvidence(event.target.value)} placeholder="Exact wording from the request" />
                </label>
            </div>
            <div className="brief-actions">
                <button className="button button-primary" type="submit" disabled={!newDeliverable.trim() || disabled}>Add item</button>
                <button className="button button-quiet" type="button" onClick={() => { setAdding(false); setNewDeliverable(""); setNewEvidence(""); }}>Cancel</button>
            </div>
        </form>
    );
    return (
        <article className={`dash-card checklist-card${checklistView === "board" ? " checklist-board-card" : ""}`}>
            <header className="card-heading">
                <span className="card-icon"><i className="bi bi-list-check" aria-hidden="true" /></span>
                <h2 id="deliverables-checklist">Deliverables checklist</h2>
            </header>
            <div className="checklist-tabs" role="group" aria-label="Checklist views">
                <button type="button" aria-pressed={checklistView === "list"} onClick={() => setChecklistView("list")}>
                    <i className="bi bi-list-check" aria-hidden="true" />List
                </button>
                <button type="button" aria-pressed={checklistView === "board"} onClick={() => setChecklistView("board")}>
                    <i className="bi bi-layout-three-columns" aria-hidden="true" />Board
                </button>
            </div>
            {checklistView === "board" && (
                <>
                    {adding && addForm}
                    <div className="board-top-controls">
                        {!adding && <button className="button button-secondary" type="button" onClick={() => setAdding(true)} disabled={disabled}>
                            <i className="bi bi-plus-lg" aria-hidden="true" />Add deliverable
                        </button>}
                        <button
                            type="button"
                            className={`button board-optimize${board.optimized ? " is-active" : ""}`}
                            aria-pressed={board.optimized}
                            title="Prioritize confirmed work, then cards closest to completion."
                            onClick={() => setBoard((current) => ({ ...current, optimized: !current.optimized }))}
                        >
                            <i className="bi bi-sort-down" aria-hidden="true" />Optimize board
                        </button>
                        {board.optimized && <span className="board-order-note" role="status">Confirmed work first, then closest to completion.</span>}
                    </div>
                    <DeliverableBoard
                        items={deliverables}
                        keys={keys}
                        cards={cards}
                        optimized={board.optimized}
                        onToggleCard={(key, collapsed) => updateBoardCard(key, { collapsed })}
                        saving={disabled}
                        canChangeProgress={canChangeProgress}
                        onRemove={removeDeliverable}
                        onMove={moveDeliverable}
                        onToggleComplete={toggleComplete}
                        onSubtasks={(key, subtasks) => updateBoardCard(key, { subtasks })}
                    />
                    <section className="board-recommendations" aria-labelledby="board-recommendations-title">
                        <h3 id="board-recommendations-title"><i className="bi bi-stars" aria-hidden="true" />AI recommendations</h3>
                        {recommendations.length ? <ul>{recommendations.map(([key, idea]) => (
                            <li key={key}>
                                <div className="board-recommendation-copy">
                                    <h4>{idea.title}</h4>
                                    {idea.reason && <p>{idea.reason}</p>}
                                </div>
                                <div className="board-recommendation-actions">
                                    <button type="button" className="button button-secondary" onClick={() => acceptRecommendation(idea.title)} disabled={disabled} aria-label={`Add ${idea.title} to board`}>Add</button>
                                    <button type="button" className="icon-button" onClick={() => setBoard((current) => ({ ...current, dismissed: [...current.dismissed, key] }))} aria-label={`Dismiss recommendation: ${idea.title}`}><i className="bi bi-x-lg" aria-hidden="true" /></button>
                                </div>
                            </li>
                        ))}</ul> : <p className="empty-state">No recommendations to review.</p>}
                    </section>
                </>
            )}
            {checklistView === "list" && <>
                <div className="deliverables-table-head"><span>Deliverable</span><span>{canChangeProgress ? "Scope status" : "Status"}</span><span>Actions</span></div>
                <ul className="deliverables-list">
                    {!canChangeProgress && deliverables.map((item, index) => {
                        const stage = stageFor(item, cards[keys[index]]);
                        const id = data.delivery_ids?.[index];
                        return <li key={id || keys[index]} className={item.completed ? "is-complete" : ""}>
                            <div className="deliverable-main"><div className="deliverable-copy">
                                <span className="deliverable-title">{item.title}</span>
                                {item.source_quote && <small>Source: “{item.source_quote}”</small>}
                            </div></div>
                            <span>{BOARD_STAGES.find(([value]) => value === stage)?.[1]}</span>
                            <div className="deliverable-actions">{stage === "todo" && id && (
                                <button type="button" className="row-action delete-row" onClick={() => removeDeliverable(index)}
                                    disabled={disabled} aria-label={`Remove ${item.title}`}>
                                    <i className="bi bi-trash3" aria-hidden="true" />
                                </button>
                            )}</div>
                        </li>;
                    })}
                    {canChangeProgress && deliverables.map((item, index) => <li key={`${item.title}-${index}`} className={item.completed ? "is-complete" : ""}>
                        <div className="deliverable-main"><label className="check-control"><input type="checkbox" checked={Boolean(item.completed)} disabled={disabled} onChange={() => toggleComplete(index)} aria-label={`Mark ${item.title} ${item.completed ? "not done" : "done"}`} /></label>
                            {editingIndex === index ? (
                                <form id="deliverable-edit-form" className="deliverable-edit-fields" onSubmit={(event) => {
                                    event.preventDefault();
                                    saveDeliverableEdit(index);
                                }} onKeyDown={(event) => {
                                    if (event.key === "Escape") setEditingIndex(-1);
                                }}>
                                    <input className="deliverable-edit-input" value={editValue} autoFocus
                                        onChange={(event) => setEditValue(event.target.value)} aria-label="Edit deliverable name" />
                                    <input className="deliverable-edit-input evidence-input" value={editEvidence}
                                        onChange={(event) => setEditEvidence(event.target.value)}
                                        placeholder="Exact source phrase (optional)" aria-label="Source evidence from original request" />
                                </form>
                            ) : <div className="deliverable-copy"><span className="deliverable-title">{item.title}</span>{item.source_quote && <small>Source: “{item.source_quote}”</small>}</div>}
                        </div>
                        <select className={`scope-select ${item.status === "confirmed" ? "is-confirmed" : "is-proposed"}`} value={item.status === "confirmed" ? "confirmed" : "needs_clarification"} disabled={disabled} onChange={(event) => changeScope(index, event.target.value)} aria-label={`Scope status for ${item.title}`}><option value="needs_clarification">Suggested</option><option value="confirmed">Confirmed</option></select>
                        <div className="deliverable-actions">{editingIndex === index ? <><button key="save" type="submit" form="deliverable-edit-form" className="row-action save-row" disabled={!editValue.trim() || disabled} aria-label="Save deliverable"><i className="bi bi-check2" aria-hidden="true" /></button><button type="button" className="row-action" onClick={() => { setEditingIndex(-1); setEditValue(""); setEditEvidence(""); }} aria-label="Cancel edit"><i className="bi bi-x-lg" aria-hidden="true" /></button></> : <><button key="edit" type="button" className="row-action" onClick={() => { setEditingIndex(index); setEditValue(item.title); setEditEvidence(item.source_quote || ""); }} aria-label={`Edit ${item.title}`}><i className="bi bi-pencil" aria-hidden="true" /></button><button type="button" className="row-action delete-row" onClick={() => removeDeliverable(index)} disabled={disabled} aria-label={`Remove ${item.title}`}><i className="bi bi-trash3" aria-hidden="true" /></button></>}</div>
                    </li>)}
                    {!deliverables.length && <li className="checklist-empty">No deliverables yet. Add the first item below.</li>}
                </ul>
                {adding ? addForm : (
                    <button className="add-deliverable-button" type="button" onClick={() => setAdding(true)} disabled={disabled}><i className="bi bi-plus-lg" aria-hidden="true" />Add deliverable</button>
                )}
            </>}
            <div className="checklist-footnote"><i className="bi bi-info-circle" aria-hidden="true" />
                {canChangeProgress ? "Suggested items are editable. Confirm scope before sharing with the client."
                    : "You can add or remove items in To do. Developers update progress."}
                {saving && <span className="saving-label">Saving…</span>}
            </div>
        </article>
    );

}
