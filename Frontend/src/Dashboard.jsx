import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useOutletContext } from "react-router-dom";
import ClarificationQuestions from "./ClarificationQuestions";
import DeliverableBoard from "./DeliverableBoard";
import RequestPreview from "./RequestPreview";
import ProjectDocuments from "./ProjectDocuments";
import RequestChanges from "./RequestChanges";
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
    professional_draft: "Develop a modern e-commerce website with integrated payments. The client has requested a quick turnaround.",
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

function readinessFor(brief) {
    const confirmed = brief.confirmed_requirements?.length || 0;
    const unclear = brief.unclear_wording?.length || 0;
    const missing = brief.missing_decisions?.length || 0;
    const total = confirmed + unclear + missing;
    return total ? Math.round(((confirmed + unclear * 0.6) / total) * 100) : 0;
}

const readinessAreas = [
    { label: "Frontend", pattern: /\b(?:front[ -]?end|ui|ux|pages?|screens?|layouts?|design|website|responsive|components?|forms?|accessibility)\b/i },
    { label: "Backend", pattern: /\b(?:back[ -]?end|servers?|databases?|storage|authentication|authori[sz]ation|api|endpoints?|data model)\b/i },
    { label: "Integration", pattern: /\b(?:integrat\w*|payments?|webhooks?|third[ -]party|single sign[ -]on|sso|oauth)\b/i },
];

function readinessByArea(deliverables) {
    const areas = [...readinessAreas, { label: "Other scope" }]
        .map((area) => ({ ...area, confirmed: 0, total: 0 }));

    for (const item of deliverables) {
        const title = item.title || "";
        // An explicit integration takes precedence over interface or API keywords.
        const area = areas[2].pattern.test(title)
            ? areas[2]
            : areas.find(({ pattern }) => pattern?.test(title)) || areas[3];
        area.total += 1;
        area.confirmed += Number(item.status === "confirmed");
    }

    return areas.filter(({ pattern, total }) => pattern || total);
}

function DecisionGroup({ kind, title, decisions, titleField, detailField }) {
    if (!decisions?.length) return null;

    return (
        <section className={`decision-group decision-group-${kind}`}>
            <h3>{title}</h3>
            <ul>{decisions.map((item, index) => (
                <li key={`${item[titleField]}-${index}`}>
                    <strong className="decision-tag">{item[titleField]}</strong>
                    <p>{item[detailField]}</p>
                </li>
            ))}</ul>
        </section>
    );
}

const workspacePages = [
    ["brief", "Brief"],
    ["checklist", "Checklist"],
    ["decisions", "Open decisions"],
];

const briefSections = {
    draft: "project-brief",
    questions: "clarification-questions",
};

function OverviewTile({ name, label, icon, expanded, onToggle, children, panel, accessibleLabel, detail }) {
    const triggerId = `overview-tile-${name}`;
    const panelId = `overview-panel-${name}`;

    return (
        <div className={`dashboard-tile-shell dashboard-${name}-tile${expanded ? " is-expanded" : ""}`}>
            <button
                id={triggerId}
                type="button"
                className="dashboard-tile"
                aria-expanded={expanded}
                aria-controls={panelId}
                aria-label={accessibleLabel}
                onClick={() => onToggle(name)}
            >
                <span className="dashboard-tile-title">
                    <span className="dashboard-tile-icon"><i className={`bi ${icon}`} aria-hidden="true" /></span>
                    <span className="dashboard-tile-heading"><span>{label}</span>{detail && <span className="dashboard-tile-detail">{detail}</span>}</span>
                    <i className="bi bi-chevron-down dashboard-tile-chevron" aria-hidden="true" />
                </span>
                {name === "readiness" && children}
            </button>
            <section id={panelId} className="dashboard-tile-panel" aria-labelledby={triggerId} hidden={!expanded}>
                {panel}
            </section>
        </div>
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
    const { recordBrief } = useOutletContext();
    const { pathname, search, hash } = useLocation();
    const viewParam = new URLSearchParams(search).get("view");
    const view = workspacePages.some(([page]) => page === viewParam) ? viewParam : "brief";
    const sectionFromHash = hash.slice(1);
    const briefSection = Object.values(briefSections).includes(sectionFromHash)
        ? sectionFromHash
        : Object.hasOwn(briefSections, viewParam) ? briefSections[viewParam] : "";
    const scrollTarget = view === "brief" && briefSection ? briefSection : view;
    const previousTarget = useRef("");
    const [brief, setBrief] = useState(null);
    const workspaceReady = !briefId || Boolean(brief);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState(null);
    const [requestNotice, setRequestNotice] = useState("");
    const requestDialog = useRef(null);
    const briefEditorDialog = useRef(null);
    const [checklistView, setChecklistView] = useState("list");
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
    const [expandedTile, setExpandedTile] = useState("");
    const [selectedSuggestions, setSelectedSuggestions] = useState([]);
    const [revisionPending, setRevisionPending] = useState(false);
    const [briefDraft, setBriefDraft] = useState({ title: "", summary: "" });
    const [editedBrief, setEditedBrief] = useState(null);

    useEffect(() => {
        if (!workspaceReady || previousTarget.current === scrollTarget) return;
        const fromTarget = previousTarget.current;
        previousTarget.current = scrollTarget;
        const heading = document.getElementById(scrollTarget);
        if (heading) {
            heading.focus({ preventScroll: true });
            heading.scrollIntoView({ block: "nearest" });
        } else if (fromTarget) {
            window.scrollTo({ top: 0, behavior: "instant" });
        }
    }, [scrollTarget, workspaceReady]);

    function viewTarget(page) {
        const params = new URLSearchParams(search);
        if (briefId && pathname === "/dashboard" && !params.has("id") && !params.has("briefId")) {
            params.set("id", briefId);
        }
        if (page === "brief") params.delete("view");
        else params.set("view", page);
        return { pathname, search: params.toString() };
    }

    useEffect(() => {
        try { localStorage.setItem(boardKey, JSON.stringify(board)); }
        catch { /* Board details remain available in this session. */ }
    }, [boardKey, board]);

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

    useEffect(() => {
        if (!notice) return undefined;
        const timeout = window.setTimeout(() => setNotice(null), 5000);
        return () => window.clearTimeout(timeout);
    }, [notice]);

    const title = brief?.title;
    useEffect(() => {
        if (briefId && title) recordBrief?.(briefId, title);
    }, [briefId, title, recordBrief]);

    const data = brief || exampleBrief;
    const { originalRequest, priorAnswers } = splitBriefRequest(data.original_request);
    const readiness = useMemo(() => readinessFor(data), [data]);
    const deliverables = data.deliverables || [];
    const areaReadiness = readinessByArea(deliverables);
    const keys = useMemo(() => itemKeys(data.deliverables || []), [data.deliverables]);
    const deliverableTitles = new Set(deliverables.map(({ title }) => normalizedTitle(title)));
    const recommendations = [...new Map(recommendationsFor(data).map((idea) => [normalizedTitle(idea.title), idea]))]
        .filter(([key]) => !deliverableTitles.has(key) && !board.dismissed.includes(key));
    const scopeItems = [...new Map([
        ...deliverables.map(({ title }) => title),
        ...(data.confirmed_requirements || []).map(({ requirement }) => requirement),
    ].filter((item) => typeof item === "string" && item.trim())
        .map((item) => [normalizedTitle(item), item.trim()])).values()];
    const scopeTitles = new Set(scopeItems.map(normalizedTitle));
    const newSuggestions = recommendations.filter(([key]) => !scopeTitles.has(key)).map(([, { title }]) => title);
    const missingCount = data.missing_decisions?.length || 0;
    const unclearCount = data.unclear_wording?.length || 0;
    const openCount = missingCount + unclearCount;
    const requestText = originalRequest || "No original request was saved with this brief.";
    const generatedBrief = data.professional_draft?.trim();
    const briefBody = editedBrief ?? (generatedBrief || originalRequest);
    const briefText = [data.title, briefBody].filter(Boolean).join("\n\n");

    function showNotice(message, kind = "success") {
        setNotice({ message, kind });
    }

    async function copyText(text, successMessage, notify = showNotice) {
        try {
            await navigator.clipboard.writeText(text);
            notify(successMessage);
        } catch {
            notify("Clipboard access is unavailable. Select and copy the text instead.", "error");
        }
    }

    function showOriginalRequest() {
        setRequestNotice("");
        requestDialog.current?.showModal();
    }

    async function persistDeliverables(nextItems, nextRequirements = data.confirmed_requirements || []) {
        if (saveInFlight.current) return;
        const updatedBrief = { ...data, deliverables: nextItems, confirmed_requirements: nextRequirements };
        setBrief(updatedBrief);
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
            showNotice("Checklist changes saved.");
        } catch (saveError) {
            showNotice(`${saveError.message} Your changes remain on this page.`, "error");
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
        if (!BOARD_STAGES.some(([value]) => value === stage)) return;
        const done = stage === "done";
        if (!done) updateBoardCard(key, { stage });
        if (Boolean(item.completed) !== done) {
            const next = deliverables.map((entry, entryIndex) => entryIndex === index ? { ...entry, completed: done } : entry);
            persistDeliverables(next);
        }
    }

    function acceptRecommendation(title) {
        if (saveInFlight.current || deliverableTitles.has(normalizedTitle(title))) return;
        persistDeliverables(
            [...deliverables, { title, status: "needs_clarification", completed: false }],
        );
    }

    function toggleComplete(index) {
        const next = deliverables.map((item, itemIndex) => itemIndex === index ? { ...item, completed: !item.completed } : item);
        persistDeliverables(next);
    }

    function changeScope(index, status) {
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
        if (!title || saveInFlight.current) return;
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
        if (!title || saveInFlight.current) return;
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
        if (previousTitle !== title) {
            setBoard((current) => ({ ...current, cards: remapCards(current.cards, deliverables, next) }));
        }
        persistDeliverables(next, nextRequirements);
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
        persistDeliverables(next, nextRequirements);
        setEditingIndex(-1);
    }

    function toggleSuggestion(action, title) {
        setSelectedSuggestions((current) => {
            const previous = current.find((item) => item.title === title);
            const remaining = current.filter((item) => item.title !== title);
            return previous?.action === action ? remaining : [...remaining, { action, title }];
        });
    }

    function focusOverviewTile(tile) {
        requestAnimationFrame(() => {
            const trigger = document.getElementById(`overview-tile-${tile}`);
            trigger?.focus({ preventScroll: true });
            trigger?.scrollIntoView({ block: "nearest" });
        });
    }

    function toggleOverviewTile(tile) {
        setExpandedTile((current) => current === tile ? "" : tile);
        focusOverviewTile(tile);
    }

    function showBriefEditor() {
        setBriefDraft({ title: data.title || "", summary: briefBody });
        briefEditorDialog.current.showModal();
    }

    function closeBriefEditor() {
        briefEditorDialog.current.close();
    }

    async function saveBrief(event) {
        event.preventDefault();
        if (saveInFlight.current) return;
        const title = briefDraft.title.trim() || data.title;
        const nextText = briefDraft.summary.trim();
        setBrief({ ...data, title });
        setEditedBrief(nextText);
        closeBriefEditor();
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
                showNotice("Brief title saved. Your edited summary is kept in this view.");
            } catch (saveError) {
                showNotice(`${saveError.message} Your edit remains on this page.`, "error");
            } finally {
                saveInFlight.current = false;
                setSaving(false);
            }
        } else {
            showNotice("Brief updated for this session.");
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
    const decisionGroups = (
        <>
            <DecisionGroup kind="unclear" title="Unclear wording" decisions={data.unclear_wording} titleField="quote" detailField="reason" />
            <DecisionGroup kind="missing" title="Missing details" decisions={data.missing_decisions} titleField="topic" detailField="description" />
            {!openCount && <p className="empty-state">No open decisions.</p>}
        </>
    );

    const checklist = (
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
                        {!adding && <button className="button button-secondary" type="button" onClick={() => setAdding(true)} disabled={saving}>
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
                        cards={board.cards}
                        optimized={board.optimized}
                        onToggleCard={(key, collapsed) => updateBoardCard(key, { collapsed })}
                        saving={saving}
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
                                    <button type="button" className="button button-secondary" onClick={() => acceptRecommendation(idea.title)} disabled={saving} aria-label={`Add ${idea.title} to board`}>Add</button>
                                    <button type="button" className="icon-button" onClick={() => setBoard((current) => ({ ...current, dismissed: [...current.dismissed, key] }))} aria-label={`Dismiss recommendation: ${idea.title}`}><i className="bi bi-x-lg" aria-hidden="true" /></button>
                                </div>
                            </li>
                        ))}</ul> : <p className="empty-state">No recommendations to review.</p>}
                    </section>
                </>
            )}
            {checklistView === "list" && <>
                <div className="deliverables-table-head"><span>Deliverable</span><span>Scope status</span><span>Actions</span></div>
                <ul className="deliverables-list">
                    {deliverables.map((item, index) => <li key={`${item.title}-${index}`} className={item.completed ? "is-complete" : ""}>
                        <div className="deliverable-main"><label className="check-control"><input type="checkbox" checked={Boolean(item.completed)} disabled={saving} onChange={() => toggleComplete(index)} aria-label={`Mark ${item.title} ${item.completed ? "not done" : "done"}`} /></label>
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
                        <select className={`scope-select ${item.status === "confirmed" ? "is-confirmed" : "is-proposed"}`} value={item.status === "confirmed" ? "confirmed" : "needs_clarification"} disabled={saving} onChange={(event) => changeScope(index, event.target.value)} aria-label={`Scope status for ${item.title}`}><option value="needs_clarification">Suggested</option><option value="confirmed">Confirmed</option></select>
                        <div className="deliverable-actions">{editingIndex === index ? <><button key="save" type="submit" form="deliverable-edit-form" className="row-action save-row" disabled={!editValue.trim() || saving} aria-label="Save deliverable"><i className="bi bi-check2" aria-hidden="true" /></button><button type="button" className="row-action" onClick={() => { setEditingIndex(-1); setEditValue(""); setEditEvidence(""); }} aria-label="Cancel edit"><i className="bi bi-x-lg" aria-hidden="true" /></button></> : <><button key="edit" type="button" className="row-action" onClick={() => { setEditingIndex(index); setEditValue(item.title); setEditEvidence(item.source_quote || ""); }} aria-label={`Edit ${item.title}`}><i className="bi bi-pencil" aria-hidden="true" /></button><button type="button" className="row-action delete-row" onClick={() => removeDeliverable(index)} disabled={saving} aria-label={`Remove ${item.title}`}><i className="bi bi-trash3" aria-hidden="true" /></button></>}</div>
                    </li>)}
                    {!deliverables.length && <li className="checklist-empty">No deliverables yet. Add the first item below.</li>}
                </ul>
                {adding ? addForm : (
                    <button className="add-deliverable-button" type="button" onClick={() => setAdding(true)} disabled={saving}><i className="bi bi-plus-lg" aria-hidden="true" />Add deliverable</button>
                )}
            </>}
            <div className="checklist-footnote"><i className="bi bi-info-circle" aria-hidden="true" />Suggested items are editable. Confirm scope before sharing with the client.{saving && <span className="saving-label">Saving…</span>}</div>
        </article>
    );

    const suggestionTiles = [
        { name: "new-suggestions", action: "Add", label: "New suggestions", icon: "bi-plus-circle", options: newSuggestions, empty: "No new suggestions for this brief." },
        { name: "edit-suggestions", action: "Edit", label: "Edit suggestions", icon: "bi-pencil-square", options: scopeItems, empty: "No scope items to edit." },
        { name: "remove-suggestions", action: "Remove", label: "Remove suggestions", icon: "bi-dash-circle", options: scopeItems, empty: "No scope items to remove." },
    ];
    const suggestionCards = Object.fromEntries(suggestionTiles.map(({ name, action, label, icon, options, empty }) => {
        const selectedCount = selectedSuggestions.filter((item) => item.action === action).length;
        return [name, (
            <OverviewTile key={name} name={name} label={label} icon={icon}
                expanded={expandedTile === name} onToggle={toggleOverviewTile}
                detail={`${options.length} available`}
                panel={(
                    <div className="dash-card dashboard-suggestion-options">
                        {options.length ? options.map((title) => (
                            <button key={title} type="button" disabled={saving || revisionPending}
                                aria-pressed={selectedSuggestions.some((item) => item.action === action && item.title === title)}
                                onClick={() => toggleSuggestion(action, title)}>
                                {title}
                            </button>
                        )) : <p className="empty-state">{empty}</p>}
                    </div>
                )}
            >
                {selectedCount > 0 && <span className="dashboard-suggestion-selection">{selectedCount} selected for review</span>}
            </OverviewTile>
        )];
    }));

    const overviewTiles = {
        ...suggestionCards,
        readiness: (
            <OverviewTile
                key="readiness"
                name="readiness"
                label="Readiness score"
                icon="bi-bar-chart"
                expanded={expandedTile === "readiness"}
                onToggle={toggleOverviewTile}
                accessibleLabel={`Readiness score, ${readiness}%`}
                detail={`${readiness}% complete`}
                panel={(
                    <div className="dash-card dashboard-readiness-panel">
                        <section aria-labelledby="dashboard-readiness-areas">
                            <h3 id="dashboard-readiness-areas">Confirmed scope by area</h3>
                            <ul className="dashboard-readiness-areas">
                                {areaReadiness.map(({ label, confirmed, total }) => (
                                    <li key={label}>
                                        <div className="dashboard-readiness-area-label">
                                            <span>{label}</span>
                                            <span>{total ? `${confirmed} of ${total} confirmed` : "No deliverables yet"}</span>
                                        </div>
                                        {total ? (
                                            <progress className="dashboard-readiness-area-bar" value={confirmed} max={total}
                                                aria-label={`${label} scope confirmation`} aria-valuetext={`${confirmed} of ${total} confirmed`} />
                                        ) : <span className="dashboard-readiness-area-bar is-empty" aria-hidden="true" />}
                                    </li>
                                ))}
                            </ul>
                        </section>
                        <dl className="dashboard-readiness-breakdown">
                            <div><dt>Confirmed requirements</dt><dd>{data.confirmed_requirements?.length || 0}</dd></div>
                            <div><dt>Missing details</dt><dd>{missingCount}</dd></div>
                            <div><dt>Unclear wording</dt><dd>{unclearCount}</dd></div>
                        </dl>
                    </div>
                )}
            >
                {expandedTile === "readiness" ? (
                    <span className="dashboard-readiness-overall" aria-hidden="true">
                        <span className="dashboard-readiness-track">
                            <span style={{ width: `${readiness}%` }} />
                        </span>
                        <strong>{readiness}%</strong>
                    </span>
                ) : (
                    <span className="dashboard-readiness-ring"
                        style={{ "--brief-readiness-value": `${readiness}%` }} aria-hidden="true">
                        {readiness}%
                    </span>
                )}
            </OverviewTile>
        ),
    };
    const visibleTiles = [...suggestionTiles.map(({ name }) => name), "readiness"];
    const orderedTiles = expandedTile ? [expandedTile, ...visibleTiles.filter((tile) => tile !== expandedTile)] : visibleTiles;

    return (
        <main className="dashboard-page">
            <header className="dashboard-heading">
                <h1>{data.title || "Project brief"}</h1>
            </header>

            <div className="workspace-toolbar">
                <nav className="workspace-index" aria-label="Project brief navigation">
                    {workspacePages.map(([page, label]) => (
                        <Link key={page} to={viewTarget(page)} aria-current={view === page ? "page" : undefined}>
                            {label}
                        </Link>
                    ))}
                </nav>
                <ProjectDocuments brief={data} originalRequest={originalRequest} answers={priorAnswers} summary={briefBody} />
            </div>

            {notice && (
                <div className="dashboard-toast" role={notice.kind === "error" ? "alert" : "status"}>
                    <i className={`bi ${notice.kind === "error" ? "bi-exclamation-circle" : "bi-check-circle"}`} aria-hidden="true" />
                    <span>{notice.message}</span>
                    <button className="icon-button" type="button" onClick={() => setNotice(null)} aria-label="Dismiss notification">
                        <i className="bi bi-x-lg" aria-hidden="true" />
                    </button>
                </div>
            )}

            <section className="workspace-brief-page" hidden={view !== "brief"} aria-label="Project brief workspace">
                <article className="dash-card request-card workspace-text-card" aria-labelledby="request-preview-title">
                    <header className="card-heading request-card-heading">
                        <span className="card-icon"><i className="bi bi-chat-left-text" aria-hidden="true" /></span>
                        <h2 id="request-preview-title">Request</h2>
                        <button className="button button-secondary" type="button" aria-haspopup="dialog" aria-controls="original-request-dialog" onClick={showOriginalRequest}>
                            View full request
                        </button>
                    </header>
                    <RequestPreview request={requestText} />
                    <RequestChanges
                        originalRequest={originalRequest}
                        priorAnswers={priorAnswers}
                        briefText={briefText}
                        selected={selectedSuggestions}
                        onToggleSuggestion={toggleSuggestion}
                        onClearSuggestions={() => setSelectedSuggestions([])}
                        pending={revisionPending}
                        setPending={setRevisionPending}
                        disabled={saving}
                        onApplyExample={briefId ? undefined : (revision, revisedRequest) => {
                            setBrief((current) => ({ ...(current || exampleBrief), original_request: revisedRequest }));
                            setEditedBrief([briefBody, "Requested changes", revision].filter(Boolean).join("\n\n"));
                            showNotice("Changes applied to the example brief.");
                        }}
                    />
                </article>

                <dialog id="original-request-dialog" ref={requestDialog} className="project-document-dialog original-request-dialog" aria-labelledby="original-request-title">
                    <header className="card-heading">
                        <h2 id="original-request-title">Original request</h2>
                        <button className="icon-button" type="button" onClick={() => requestDialog.current.close()} aria-label="Close original request">
                            <i className="bi bi-x-lg" aria-hidden="true" />
                        </button>
                    </header>
                    <pre tabIndex={0}>{requestText}</pre>
                    {originalRequest && (
                        <footer className="brief-actions original-request-actions">
                            <button className="button button-secondary" type="button" onClick={() => copyText(originalRequest, "Original request copied.", setRequestNotice)}>
                                <i className="bi bi-copy" aria-hidden="true" />Copy request
                            </button>
                            <span className="original-request-notice" role="status">{requestNotice}</span>
                        </footer>
                    )}
                </dialog>

                <dialog id="brief-editor-dialog" ref={briefEditorDialog} className="project-document-dialog brief-editor-dialog" aria-labelledby="brief-editor-title">
                    <header className="card-heading">
                        <h2 id="brief-editor-title">Edit project brief</h2>
                        <button className="icon-button" type="button" onClick={closeBriefEditor} aria-label="Close brief editor">
                            <i className="bi bi-x-lg" aria-hidden="true" />
                        </button>
                    </header>
                    <form className="brief-editor-form" onSubmit={saveBrief}>
                        <label className="brief-editor-label" htmlFor="brief-title-input">Project title</label>
                        <input id="brief-title-input" className="brief-editor-input" value={briefDraft.title}
                            onChange={(event) => setBriefDraft({ ...briefDraft, title: event.target.value })} />
                        <label className="brief-editor-label" htmlFor="brief-summary-input">Project summary</label>
                        <textarea id="brief-summary-input" className="brief-editor" value={briefDraft.summary} data-enter-newline
                            onChange={(event) => setBriefDraft({ ...briefDraft, summary: event.target.value })} />
                        <footer className="brief-actions">
                            <button className="button button-quiet" type="button" onClick={closeBriefEditor}>Cancel</button>
                            <button className="button button-primary" type="submit" disabled={saving}>Save brief</button>
                        </footer>
                    </form>
                </dialog>

                <article className="dash-card brief-card workspace-text-card" id="brief-review" aria-labelledby="project-brief">
                    <header className="card-heading brief-card-heading">
                        <div>
                            <div className="brief-heading-title">
                                <span className="card-icon"><i className="bi bi-file-earmark-text" aria-hidden="true" /></span>
                                <h2 id="project-brief" tabIndex={-1}>Editable project brief</h2>
                            </div>
                            <div className="brief-readiness-details" aria-label="Open decision counts">
                                {openCount ? <>
                                    <span className="brief-status-tag brief-status-missing">{missingCount} missing</span>
                                    <span className="brief-status-tag brief-status-unclear">{unclearCount} unclear</span>
                                </> : <span>No open decisions</span>}
                            </div>
                        </div>
                        <button className="icon-button" type="button" aria-label="Copy project brief" onClick={() => copyText(briefText, "Project brief copied.")}>
                            <i className="bi bi-copy" aria-hidden="true" />
                        </button>
                        <button className="icon-button" type="button" aria-label="Edit project brief" aria-haspopup="dialog" aria-controls="brief-editor-dialog" onClick={showBriefEditor}>
                            <i className="bi bi-pencil-square" aria-hidden="true" />
                        </button>
                    </header>
                    <div className="brief-copy workspace-card-scroll" tabIndex={0} role="region" aria-labelledby="project-brief">
                        <h3 className="brief-title">{data.title}</h3>
                        {briefBody && <p className="brief-summary">{briefBody}</p>}
                    </div>
                </article>

                <section className="dashboard-summary" aria-label="Brief overview">
                    {orderedTiles.map((tile) => overviewTiles[tile])}
                </section>

                <div className="dashboard-detail dashboard-questions-full">
                    <ClarificationQuestions
                        briefId={briefId}
                        items={data.client_questions || []}
                        originalRequest={originalRequest}
                        priorAnswers={priorAnswers}
                    />
                </div>
            </section>

            <section className="dashboard-detail" hidden={view !== "checklist"} aria-labelledby="deliverables-checklist">
                {checklist}
            </section>

            <section className="dashboard-detail" hidden={view !== "decisions"} aria-labelledby="brief-decisions-title">
                <article className="dash-card">
                    <header className="card-heading">
                        <span className="card-icon"><i className="bi bi-exclamation-circle" aria-hidden="true" /></span>
                        <h2 id="brief-decisions-title">Open decisions</h2>
                    </header>
                    <div className="workspace-decisions-content">{decisionGroups}</div>
                </article>
            </section>
        </main>
    );
}
