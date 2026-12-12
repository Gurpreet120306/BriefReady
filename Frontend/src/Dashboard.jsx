import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import ClarificationQuestions from "./ClarificationQuestions";
import DeliverableBoard from "./DeliverableBoard";
import ProjectDocuments from "./ProjectDocuments";
import { BOARD_STAGES, itemKeys, normalizedTitle, readBoard, recommendationsFor, remapCards, stageFor } from "./boardState";
import { API_BASE_URL } from "./briefApi";
import RequireSession from "./RequireSession";
import { splitBriefRequest } from "./briefClarifications";
import { useBriefId } from "./briefHistory";
import "./Dashboard.css";
import "./DeliverableBoard.css";

const exampleBrief = {
    title: "E-commerce website",
    original_request: "Build a modern e-commerce website with payment integration. I need it ASAP.",
    confirmed_requirements: [
        { requirement: "E-commerce website", source_quote: "e-commerce website" },
        { requirement: "Payment integration", source_quote: "payment integration" },
    ],
    recommended_ideas: [
        { title: "Test the payment failure flow", reason: "Confirm that customers can retry checkout without placing duplicate orders." },
        { title: "Define the order confirmation email", reason: "Agree on what customers receive after a successful purchase." },
    ],
    unclear_wording: [
        { quote: "modern", reason: "Design direction needs an example or preference." },
        { quote: "ASAP", reason: "A specific launch date is needed." },
    ],
    missing_decisions: [
        { topic: "Number of pages", description: "No pages were specified." },
        { topic: "Budget", description: "No budget range was provided." },
        { topic: "Content ownership", description: "Who supplies product copy and images?" },
        { topic: "Acceptance criteria", description: "How will the finished work be approved?" },
    ],
    deliverables: [
        { title: "E-commerce website", status: "confirmed", source_quote: "e-commerce website", completed: false },
        { title: "Payment integration", status: "confirmed", source_quote: "payment integration", completed: false },
        { title: "Home page", status: "needs_clarification", completed: false },
        { title: "Products page", status: "needs_clarification", completed: false },
        { title: "Cart page", status: "needs_clarification", completed: false },
        { title: "Checkout page", status: "needs_clarification", completed: false },
    ],
    client_questions: [
        { question: "What date must the site go live?", related_topic: "Delivery deadline" },
        { question: "Which pages should the site include?", related_topic: "Number of pages" },
        { question: "What budget range has been approved?", related_topic: "Budget" },
        { question: "Who supplies product copy and images?", related_topic: "Content ownership" },
        { question: "Which sites reflect the desired design?", related_topic: "Design direction" },
        { question: "What tests will the client use to sign off?", related_topic: "Acceptance criteria" },
    ],
};

function toBriefText(brief) {
    const items = (brief.deliverables || []).map((item) => item.title.trim()).filter(Boolean);
    const open = [
        ...(brief.unclear_wording || []).map((item) => item.reason),
        ...(brief.missing_decisions || []).map((item) => item.description),
    ];
    const scope = items.length ? items.join(", ") : brief.title;
    return `${brief.title}\n\n${scope}.${open.length ? `\n\nTo be confirmed\n${open.map((item) => `• ${item}`).join("\n")}` : ""}`;
}

function readinessFor(brief) {
    const confirmed = brief.confirmed_requirements?.length || 0;
    const unclear = brief.unclear_wording?.length || 0;
    const missing = brief.missing_decisions?.length || 0;
    const total = confirmed + unclear + missing;
    return total ? Math.round(((confirmed + unclear * 0.6) / total) * 100) : 0;
}

function DecisionNote({ kind, title, decisions, titleField, detailField }) {
    if (!decisions?.length) return null;

    return (
        <section className={`paper-note note-${kind} decision-note`}>
            <h3>{title}</h3>
            <ul>{decisions.map((item, index) => (
                <li key={`${item[titleField]}-${index}`}>
                    <strong>{item[titleField]}</strong>
                    <p>{item[detailField]}</p>
                </li>
            ))}</ul>
        </section>
    );
}

function jumpToSection(event) {
    const target = document.getElementById(event.currentTarget.hash.slice(1));
    if (!target || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "start" });
}

function BriefReadiness({ value, openCount, missing, unclear }) {
    return (
        <article className="dash-card score-card">
            <h2>Brief readiness</h2>
            <div className="score-line"><span>{openCount ? `${openCount} open decisions` : "No open decisions"}</span><strong>{value}%</strong></div>
            <progress max="100" value={value} aria-label="Brief readiness" />
            <p>{missing} missing · {unclear} unclear</p>
        </article>
    );
}

export default function Dashboard() {
    const briefId = useBriefId();
    if (briefId) {
        return <RequireSession><BriefWorkspace key={briefId} briefId={briefId} /></RequireSession>;
    }
    return <BriefWorkspace key="example" />;
}

function BriefWorkspace({ briefId }) {
    const recordBrief = useOutletContext();
    const [brief, setBrief] = useState(null);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const [rightCollapsed, setRightCollapsed] = useState(false);
    const gridClassName = `dashboard-grid${rightCollapsed ? " right-sidebar-collapsed" : ""}`;
    const [activeTab, setActiveTab] = useState("board");
    const [adding, setAdding] = useState(false);
    const [newDeliverable, setNewDeliverable] = useState("");
    const [newEvidence, setNewEvidence] = useState("");
    const [editingIndex, setEditingIndex] = useState(-1);
    const [editValue, setEditValue] = useState("");
    const [editEvidence, setEditEvidence] = useState("");
    const [saving, setSaving] = useState(false);
    const saveInFlight = useRef(false);
    const boardKey = `briefready-deliverable-board-${briefId || "example"}`;
    const [board, setBoard] = useState(() => readBoard(boardKey));
    const [editingBrief, setEditingBrief] = useState(false);
    const [briefDraft, setBriefDraft] = useState("");
    const [editedBrief, setEditedBrief] = useState("");
    const historyStorageKey = `briefready-checklist-history-${briefId || "example"}`;
    const [history, setHistory] = useState(() => {
        try {
            const saved = JSON.parse(localStorage.getItem(historyStorageKey) || "[]");
            return Array.isArray(saved) ? saved : [];
        }
        catch { return []; }
    });

    useEffect(() => {
        try { localStorage.setItem(boardKey, JSON.stringify(board)); }
        catch { /* Board details remain available in this session. */ }
    }, [boardKey, board]);

    useEffect(() => {
        try { localStorage.setItem(historyStorageKey, JSON.stringify(history)); }
        catch { /* Activity remains available for this page session. */ }
    }, [history, historyStorageKey]);

    useEffect(() => {
        if (!briefId) return undefined;
        let cancelled = false;
        fetch(`${API_BASE_URL}/api/v1/briefs/${briefId}`, { credentials: "include" })
            .then(async (response) => {
                const result = await response.json().catch(() => ({}));
                if (!response.ok) throw new Error(result.detail || `Request failed (${response.status})`);
                return result;
            })
            .then((result) => { if (!cancelled) setBrief(result); })
            .catch((fetchError) => { if (!cancelled) setError(fetchError.message); });
        return () => { cancelled = true; };
    }, [briefId]);

    const title = brief?.title;
    useEffect(() => {
        if (briefId && title) recordBrief?.(briefId, title);
    }, [briefId, title, recordBrief]);

    const data = brief || exampleBrief;
    const { originalRequest, priorAnswers } = splitBriefRequest(data.original_request);
    const readiness = useMemo(() => readinessFor(data), [data]);
    const deliverables = data.deliverables || [];
    const keys = useMemo(() => itemKeys(data.deliverables || []), [data.deliverables]);
    const deliverableTitles = new Set(deliverables.map(({ title }) => normalizedTitle(title)));
    const recommendations = [...new Map(recommendationsFor(data).map((idea) => [normalizedTitle(idea.title), idea]))]
        .filter(([key]) => !deliverableTitles.has(key) && !board.dismissed.includes(key));
    const completedCount = deliverables.filter((item) => item.completed).length;
    const openCount = (data.unclear_wording?.length || 0) + (data.missing_decisions?.length || 0);
    const briefText = editedBrief || toBriefText(data);

    const recordActivity = useCallback((title, action) => {
        setHistory((previous) => [{ id: `${Date.now()}-${Math.random()}`, title, action, at: new Date().toLocaleString() }, ...previous].slice(0, 100));
    }, []);

    async function copyText(text, successMessage) {
        try {
            await navigator.clipboard.writeText(text);
            setNotice(successMessage);
        } catch {
            setNotice("Clipboard access is unavailable. Select and copy the text instead.");
        }
    }

    async function persistDeliverables(nextItems, activityTitle, activityAction, nextRequirements = data.confirmed_requirements || []) {
        if (saveInFlight.current) return;
        const updatedBrief = { ...data, deliverables: nextItems, confirmed_requirements: nextRequirements };
        setBrief(updatedBrief);
        setEditedBrief("");
        if (activityTitle) recordActivity(activityTitle, activityAction);
        if (!briefId || !data.version) return;
        saveInFlight.current = true;
        setSaving(true);
        try {
            const response = await fetch(`${API_BASE_URL}/api/v1/briefs/${briefId}`, {
                method: "PATCH",
                credentials: "include",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ version: data.version, deliverables: nextItems, confirmed_requirements: nextRequirements }),
            });
            const result = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(result.detail || "Checklist could not be saved.");
            setBrief(result);
            setNotice("Checklist changes saved.");
        } catch (saveError) {
            setNotice(`${saveError.message} Your changes remain on this page.`);
        } finally {
            saveInFlight.current = false;
            setSaving(false);
        }
    }

    function updateBoardCard(key, updates) {
        setBoard((current) => ({
            ...current,
            cards: { ...current.cards, [key]: { ...current.cards[key], ...updates } },
        }));
    }

    function moveDeliverable(index, stage) {
        if (saveInFlight.current) return;
        const item = deliverables[index];
        const key = keys[index];
        if (!item || stageFor(item, board.cards[key]) === stage) return;
        const label = BOARD_STAGES.find(([value]) => value === stage)?.[1];
        if (!label) return;
        const action = `moved to ${label}`;
        const done = stage === "done";
        if (!done) updateBoardCard(key, { stage });
        if (Boolean(item.completed) !== done) {
            const next = deliverables.map((entry, entryIndex) => entryIndex === index ? { ...entry, completed: done } : entry);
            persistDeliverables(next, item.title, action);
        } else {
            recordActivity(item.title, action);
        }
    }

    function acceptRecommendation(title) {
        if (saveInFlight.current || deliverableTitles.has(normalizedTitle(title))) return;
        persistDeliverables(
            [...deliverables, { title, status: "needs_clarification", completed: false }],
            title,
            "added from AI recommendations",
        );
    }

    function toggleComplete(index) {
        const next = deliverables.map((item, itemIndex) => itemIndex === index ? { ...item, completed: !item.completed } : item);
        const changed = next[index];
        persistDeliverables(next, changed.title, changed.completed ? "marked complete" : "reopened");
    }

    function changeScope(index, status) {
        const item = deliverables[index];
        const hasSourceEvidence = item.source_quote && data.original_request?.includes(item.source_quote);
        if (status === "confirmed" && briefId && data.version && !hasSourceEvidence) {
            setNotice("Add an exact phrase from the original request as evidence before confirming this item.");
            return;
        }
        const next = deliverables.map((current, itemIndex) => itemIndex === index ? { ...current, status } : current);
        const nextRequirements = [...(data.confirmed_requirements || [])];
        const requirementIndex = nextRequirements.findIndex((requirement) => requirement.requirement === item.title);
        if (status === "confirmed" && requirementIndex < 0) nextRequirements.push({ requirement: item.title, source_quote: item.source_quote });
        if (status === "confirmed" && requirementIndex >= 0) nextRequirements[requirementIndex] = { requirement: item.title, source_quote: item.source_quote || nextRequirements[requirementIndex].source_quote };
        if (status !== "confirmed" && requirementIndex >= 0) nextRequirements.splice(requirementIndex, 1);
        persistDeliverables(next, next[index].title, status === "confirmed" ? "confirmed as in scope" : "returned to suggested scope", nextRequirements);
    }

    function addDeliverable(event) {
        event.preventDefault();
        const title = newDeliverable.trim();
        if (!title || saveInFlight.current) return;
        const quote = newEvidence.trim();
        if (quote && !data.original_request?.includes(quote)) {
            setNotice("Source evidence must be an exact phrase from the original request.");
            return;
        }
        persistDeliverables([...deliverables, { title, status: "needs_clarification", source_quote: quote || undefined, completed: false }], title, "added to the checklist");
        setNewDeliverable("");
        setNewEvidence("");
        setAdding(false);
    }

    function saveDeliverableEdit(index) {
        const title = editValue.trim();
        if (!title || saveInFlight.current) return;
        const previousTitle = deliverables[index].title;
        const quote = editEvidence.trim();
        if (quote && !data.original_request?.includes(quote)) {
            setNotice("Source evidence must be an exact phrase from the original request.");
            return;
        }
        const next = deliverables.map((item, itemIndex) => itemIndex === index ? { ...item, title, source_quote: quote || undefined } : item);
        const nextRequirements = (data.confirmed_requirements || []).map((requirement) => requirement.requirement === previousTitle && deliverables[index].status === "confirmed"
            ? { requirement: title, source_quote: quote || requirement.source_quote }
            : requirement);
        if (previousTitle !== title) {
            setBoard((current) => ({ ...current, cards: remapCards(current.cards, deliverables, next) }));
        }
        persistDeliverables(next, title, previousTitle === title ? "updated" : `renamed from “${previousTitle}”`, nextRequirements);
        setEditingIndex(-1);
        setEditValue("");
        setEditEvidence("");
    }

    function removeDeliverable(index) {
        if (saveInFlight.current) return;
        const item = deliverables[index];
        if (!window.confirm(`Remove “${item.title}” from the checklist?`)) return;
        const nextRequirements = (data.confirmed_requirements || []).filter((requirement) => requirement.requirement !== item.title);
        const next = deliverables.filter((_, itemIndex) => itemIndex !== index);
        setBoard((current) => ({ ...current, cards: remapCards(current.cards, deliverables, next, index) }));
        persistDeliverables(next, item.title, "removed from the checklist", nextRequirements);
        setEditingIndex(-1);
    }

    async function saveBrief() {
        if (saveInFlight.current) return;
        const [titleLine, ...body] = briefDraft.split("\n");
        const title = titleLine.trim() || data.title;
        const nextText = body.join("\n").trim();
        setBrief({ ...data, title });
        setEditedBrief(nextText);
        setEditingBrief(false);
        if (briefId && data.version) {
            saveInFlight.current = true;
            setSaving(true);
            try {
                const response = await fetch(`${API_BASE_URL}/api/v1/briefs/${briefId}`, {
                    method: "PATCH",
                    credentials: "include",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ version: data.version, title }),
                });
                const result = await response.json().catch(() => ({}));
                if (!response.ok) throw new Error(result.detail || "Could not save the brief.");
                setBrief(result);
                setNotice("Brief title saved. Your edited summary is kept in this view.");
            } catch (saveError) {
                setNotice(`${saveError.message} Your edit remains on this page.`);
            } finally {
                saveInFlight.current = false;
                setSaving(false);
            }
        } else {
            setNotice("Brief updated for this session.");
        }
    }

    if (briefId && !brief) {
        return (
            <main className="dashboard-page">
                <div className="dash-card workspace-message" role={error ? "alert" : "status"}>
                    <h1>{error ? "Couldn’t load this brief" : "Loading brief…"}</h1>
                    {error && <><p>{error}. Check the connection and try again.</p><div className="brief-actions"><button className="button button-primary" type="button" onClick={() => window.location.reload()}>Try again</button><Link className="button button-secondary" to="/dashboard">View example</Link></div></>}
                </div>
            </main>
        );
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
                <button className="button button-primary" type="submit" disabled={!newDeliverable.trim() || saving}>Add item</button>
                <button className="button button-quiet" type="button" onClick={() => { setAdding(false); setNewDeliverable(""); setNewEvidence(""); }}>Cancel</button>
            </div>
        </form>
    );
    const checklist = (
        <article className={`dash-card checklist-card${activeTab === "board" ? " board-card-wide" : ""}`}>
            <div className="checklist-title-row">
                <div className="checklist-title">
                    <span className="card-icon"><i className="bi bi-list-check" aria-hidden="true" /></span>
                    <div>
                        <h2 id="deliverables" tabIndex={-1}>Deliverables checklist</h2>
                        <p>Edit the proposed work, confirm scope, then track delivery.</p>
                    </div>
                </div>
                <div className="checklist-header-actions">
                    <span className="completion-count">{completedCount}<span> / {deliverables.length} done</span></span>
                    {activeTab === "board" && !adding && <button className="button button-secondary" type="button" onClick={() => setAdding(true)} disabled={saving}>
                        <i className="bi bi-plus-lg" aria-hidden="true" />Add deliverable
                    </button>}
                </div>
            </div>
            <progress className="checklist-progress" max={deliverables.length || 1} value={completedCount} aria-label="Deliverables completed" />

            {activeTab === "board" && (
                <>
                    {adding && addForm}
                    <section className="board-recommendations" aria-labelledby="board-recommendations-title">
                        <h3 id="board-recommendations-title"><i className="bi bi-stars" aria-hidden="true" />AI recommendations</h3>
                        {recommendations.length ? <ul>{recommendations.map(([key, idea]) => (
                            <li key={key}>
                                <div className="board-recommendation-copy">
                                    <h4>{idea.title}</h4>
                                    {idea.reason && <p>{idea.reason}</p>}
                                </div>
                                <button type="button" className="icon-button board-recommendation-dismiss" onClick={() => setBoard((current) => ({ ...current, dismissed: [...current.dismissed, key] }))} aria-label={`Dismiss recommendation: ${idea.title}`}><i className="bi bi-x-lg" aria-hidden="true" /></button>
                                <button type="button" className="button button-secondary board-recommendation-add" onClick={() => acceptRecommendation(idea.title)} disabled={saving}>Add to board</button>
                            </li>
                        ))}</ul> : <p className="empty-state">No recommendations to review.</p>}
                    </section>
                    <div className="board-top-controls">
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
                        cards={board.cards}
                        optimized={board.optimized}
                        onToggleCard={(key, collapsed) => updateBoardCard(key, { collapsed })}
                        saving={saving}
                        onRemove={removeDeliverable}
                        onMove={moveDeliverable}
                        onToggleComplete={toggleComplete}
                        onSubtasks={(key, subtasks) => updateBoardCard(key, { subtasks })}
                    />
                </>
            )}
            {activeTab === "checklist" ? <>
                <div className="deliverables-table-head"><span>Deliverable</span><span>Scope status</span><span>Actions</span></div>
                <ul className="deliverables-list">
                    {deliverables.map((item, index) => <li key={`${item.title}-${index}`} className={item.completed ? "is-complete" : ""}>
                        <div className="deliverable-main"><label className="check-control"><input type="checkbox" checked={Boolean(item.completed)} disabled={saving} onChange={() => toggleComplete(index)} aria-label={`Mark ${item.title} ${item.completed ? "not done" : "done"}`} /></label>
                            {editingIndex === index ? <div className="deliverable-edit-fields"><input className="deliverable-edit-input" value={editValue} autoFocus onChange={(event) => setEditValue(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") saveDeliverableEdit(index); if (event.key === "Escape") setEditingIndex(-1); }} aria-label="Edit deliverable name" /><input className="deliverable-edit-input evidence-input" value={editEvidence} onChange={(event) => setEditEvidence(event.target.value)} placeholder="Exact source phrase (optional)" aria-label="Source evidence from original request" /></div> : <div className="deliverable-copy"><span className="deliverable-title">{item.title}</span>{item.source_quote && <small>Source: “{item.source_quote}”</small>}</div>}
                        </div>
                        <select className={`scope-select ${item.status === "confirmed" ? "is-confirmed" : "is-proposed"}`} value={item.status === "confirmed" ? "confirmed" : "needs_clarification"} disabled={saving} onChange={(event) => changeScope(index, event.target.value)} aria-label={`Scope status for ${item.title}`}><option value="needs_clarification">Suggested</option><option value="confirmed">Confirmed</option></select>
                        <div className="deliverable-actions">{editingIndex === index ? <><button type="button" className="row-action save-row" onClick={() => saveDeliverableEdit(index)} disabled={saving} aria-label="Save deliverable"><i className="bi bi-check2" aria-hidden="true" /></button><button type="button" className="row-action" onClick={() => { setEditingIndex(-1); setEditValue(""); setEditEvidence(""); }} aria-label="Cancel edit"><i className="bi bi-x-lg" aria-hidden="true" /></button></> : <><button type="button" className="row-action" onClick={() => { setEditingIndex(index); setEditValue(item.title); setEditEvidence(item.source_quote || ""); }} aria-label={`Edit ${item.title}`}><i className="bi bi-pencil" aria-hidden="true" /></button><button type="button" className="row-action delete-row" onClick={() => removeDeliverable(index)} disabled={saving} aria-label={`Remove ${item.title}`}><i className="bi bi-trash3" aria-hidden="true" /></button></>}</div>
                    </li>)}
                    {!deliverables.length && <li className="checklist-empty">No deliverables yet. Add the first item below.</li>}
                </ul>
            </> : activeTab === "activity" && <div className="checklist-history-panel">{history.length ? <ol className="history-list">{history.map((entry) => <li key={entry.id}><span className="history-dot"><i className="bi bi-check2" aria-hidden="true" /></span><div><strong>{entry.title}</strong><p>{entry.action}</p><time>{entry.at}</time></div></li>)}</ol> : <div className="history-empty"><span className="empty-history-icon"><i className="bi bi-clock-history" aria-hidden="true" /></span><strong>Checklist activity will appear here</strong><p>Add, edit, confirm, or check a deliverable to start the history.</p></div>}</div>}
            {activeTab !== "activity" && <>
                {activeTab === "checklist" && (adding ? addForm : (
                    <button className="add-deliverable-button" type="button" onClick={() => setAdding(true)} disabled={saving}><i className="bi bi-plus-lg" aria-hidden="true" />Add deliverable</button>
                ))}
                <div className="checklist-footnote"><i className="bi bi-info-circle" aria-hidden="true" />Suggested items are editable. Confirm scope before sharing with the client.{saving && <span className="saving-label">Saving…</span>}</div>
            </>}
        </article>
    );

    return (
        <main className="dashboard-page">
            <header className="dashboard-heading">
                <h1>{data.title || "Project brief"}</h1>
                <ProjectDocuments brief={data} originalRequest={originalRequest} answers={priorAnswers} summary={editedBrief} />
            </header>

            <div className="workspace-index">
                <nav className="workspace-index-links" aria-label="Jump to brief section">
                    <a href="#original-request" onClick={jumpToSection}>Original request</a>
                    <a href="#deliverables" onClick={jumpToSection}>Checklist</a>
                    <a href="#clarification-questions" onClick={jumpToSection}>Questions</a>
                    {!rightCollapsed && <a href="#project-brief" onClick={jumpToSection}>Brief draft</a>}
                    <div className="workspace-index-view-group">
                        {!rightCollapsed && <a href="#open-decisions" onClick={jumpToSection}>Open decisions</a>}
                        <div className="checklist-tabs" role="group" aria-label="Checklist views">
                            <button type="button" aria-pressed={activeTab === "board"} className={activeTab === "board" ? "active" : ""} onClick={() => setActiveTab("board")}>
                                <i className="bi bi-layout-three-columns" aria-hidden="true" />Board
                            </button>
                            <button type="button" aria-pressed={activeTab === "checklist"} className={activeTab === "checklist" ? "active" : ""} onClick={() => setActiveTab("checklist")}>
                                <i className="bi bi-list-check" aria-hidden="true" />List
                            </button>
                            <button type="button" aria-pressed={activeTab === "activity"} className={activeTab === "activity" ? "active" : ""} onClick={() => setActiveTab("activity")}>
                                <i className="bi bi-clock-history" aria-hidden="true" />History <span>{history.length}</span>
                            </button>
                        </div>
                    </div>
                </nav>
                <div className="workspace-index-actions">
                    {briefId && <span className="project-state">Saved project</span>}
                    <button className="panel-toggle" type="button" onClick={() => setRightCollapsed((value) => !value)} aria-expanded={!rightCollapsed} aria-controls="brief-review"><i className="bi bi-layout-sidebar-inset-reverse" aria-hidden="true" />{rightCollapsed ? "Show review" : "Hide review"}</button>
                </div>
            </div>

            {notice && <div className="dashboard-toast" role="status"><i className="bi bi-check-circle" aria-hidden="true" />{notice}<button type="button" onClick={() => setNotice("")} aria-label="Dismiss notification"><i className="bi bi-x-lg" aria-hidden="true" /></button></div>}

            <section className={gridClassName} aria-label="Project brief workspace">
                {activeTab === "board" && checklist}
                <div className="dashboard-column dashboard-column-main">
                    <article className="dash-card request-card">
                        <div className="card-heading"><span className="card-icon"><i className="bi bi-chat-left-quote" aria-hidden="true" /></span><h2 id="original-request" tabIndex={-1}>Original request</h2><button className="icon-button" type="button" aria-label="Copy original request" onClick={() => copyText(originalRequest, "Original request copied.")}><i className="bi bi-copy" aria-hidden="true" /></button></div>
                        <blockquote>“{originalRequest || "No original request was saved with this brief."}”</blockquote>

                    </article>

                    {activeTab !== "board" && checklist}

                    <ClarificationQuestions
                        briefId={briefId}
                        items={data.client_questions || []}
                        originalRequest={originalRequest}
                        priorAnswers={priorAnswers}
                    />
                </div>

                <aside className="dashboard-column dashboard-column-side" id="brief-review" aria-label="Brief review" hidden={rightCollapsed}>
                    <BriefReadiness value={readiness} openCount={openCount} missing={data.missing_decisions?.length || 0} unclear={data.unclear_wording?.length || 0} />

                    <article className="dash-card brief-card">
                        <div className="card-heading"><span className="card-icon"><i className="bi bi-file-earmark-text" aria-hidden="true" /></span><div><h2 id="project-brief" tabIndex={-1}>Editable project brief</h2></div><span className="draft-badge"><i className="bi bi-pencil" aria-hidden="true" />Draft</span></div>
                        {editingBrief ? <label className="brief-editor-label" htmlFor="brief-editor">Edit the title and project summary<textarea id="brief-editor" className="brief-editor" value={briefDraft} onChange={(event) => setBriefDraft(event.target.value)} rows={8} /></label> : <div className="brief-copy">{briefText.split("\n\n").map((part, index) => <p key={`${index}-${part}`} className={index === 0 ? "brief-lead" : ""}>{part}</p>)}</div>}
                        <div className="brief-actions">{editingBrief ? <><button className="button button-primary" type="button" onClick={saveBrief} disabled={saving}>Save brief</button><button className="button button-quiet" type="button" onClick={() => setEditingBrief(false)}>Cancel</button></> : <><button className="button button-secondary" type="button" onClick={() => { setBriefDraft(briefText); setEditingBrief(true); }}><i className="bi bi-pencil" aria-hidden="true" />Edit brief</button><button className="button button-primary" type="button" onClick={() => copyText(briefText, "Project brief copied.")}><i className="bi bi-copy" aria-hidden="true" />Copy brief</button></>}</div>
                    </article>

                    <article className="dash-card suggestions-card">
                        <div className="card-heading">
                            <span className="card-icon"><i className="bi bi-lightbulb" aria-hidden="true" /></span>
                            <h2 id="open-decisions" tabIndex={-1}>Open decisions</h2>
                        </div>
                        <div className="suggestion-list">
                            <DecisionNote kind="unclear" title="Unclear wording" decisions={data.unclear_wording} titleField="quote" detailField="reason" />
                            <DecisionNote kind="missing" title="Missing details" decisions={data.missing_decisions} titleField="topic" detailField="description" />
                            {!openCount && <p className="empty-state">No open decisions.</p>}
                        </div>
                    </article>
                </aside>
            </section>

        </main>
    );
}
