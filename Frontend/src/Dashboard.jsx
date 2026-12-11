import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import "./Dashboard.css";

const API_BASE_URL = import.meta.env.VITE_API_URL ||
    (import.meta.env.DEV ? "http://localhost:8000" : "");

const exampleBrief = {
    title: "E-commerce website",
    original_request: "Build a modern e-commerce website with payment integration. I need it ASAP.",
    confirmed_requirements: [
        { requirement: "E-commerce website", source_quote: "e-commerce website" },
        { requirement: "Payment integration", source_quote: "payment integration" },
        { requirement: "Home page", source_quote: "four pages: Home" },
        { requirement: "Products page", source_quote: "Products" },
        { requirement: "Cart page", source_quote: "Cart" },
        { requirement: "Checkout page", source_quote: "Checkout" },
    ],
    unclear_wording: [
        { quote: "modern", reason: "Design direction needs an example or preference." },
        { quote: "ASAP", reason: "A specific launch date is needed." },
    ],
    missing_decisions: [
        { topic: "Budget", description: "No budget range was provided." },
        { topic: "Content ownership", description: "Who supplies product copy and images?" },
        { topic: "Acceptance criteria", description: "How will the finished work be approved?" },
    ],
    deliverables: [
        { title: "E-commerce website", status: "confirmed", completed: false },
        { title: "Payment integration", status: "confirmed", completed: false },
        { title: "Home page", status: "confirmed", completed: false },
        { title: "Products page", status: "confirmed", completed: false },
        { title: "Cart page", status: "confirmed", completed: false },
        { title: "Checkout page", status: "confirmed", completed: false },
    ],
    client_questions: [
        { question: "What date must the site go live?", related_topic: "Delivery deadline" },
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
    return `${brief.title}\n\n${scope}.${open.length ? `\n\nTo be confirmed: ${open.join("; ")}` : ""}`;
}

function readinessFor(brief) {
    const confirmed = brief.confirmed_requirements?.length || 0;
    const unclear = brief.unclear_wording?.length || 0;
    const missing = brief.missing_decisions?.length || 0;
    const total = confirmed + unclear + missing;
    return total ? Math.round(((confirmed + unclear * 0.6) / total) * 100) : 0;
}

function StatusPill({ kind, children }) {
    return <span className={`status-pill status-${kind}`}>{children}</span>;
}

function ReadinessRing({ value }) {
    const [animatedValue, setAnimatedValue] = useState(0);
    useEffect(() => {
        let frame;
        const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const start = performance.now();
        const duration = reduceMotion ? 0 : 900;
        const animate = (now) => {
            const progress = duration ? Math.min((now - start) / duration, 1) : 1;
            const eased = 1 - (1 - progress) ** 3;
            setAnimatedValue(Math.round(value * eased));
            if (progress < 1) frame = window.requestAnimationFrame(animate);
        };
        frame = window.requestAnimationFrame(animate);
        return () => window.cancelAnimationFrame(frame);
    }, [value]);

    const circumference = 2 * Math.PI * 43;
    return (
        <div className="readiness-ring" role="progressbar" aria-label="Brief readiness" aria-valuemin="0" aria-valuemax="100" aria-valuenow={value}>
            <svg viewBox="0 0 100 100" aria-hidden="true">
                <circle className="ring-track" cx="50" cy="50" r="43" />
                <circle className="ring-progress" cx="50" cy="50" r="43" strokeDasharray={circumference} strokeDashoffset={circumference * (1 - animatedValue / 100)} />
            </svg>
            <span>{animatedValue}<small>%</small></span>
        </div>
    );
}

export default function Dashboard() {
    const location = useLocation();
    const [searchParams] = useSearchParams();
    const initialBrief = location.state?.brief ?? null;
    const briefId = searchParams.get("id") || searchParams.get("briefId") || location.state?.briefId || initialBrief?.id;
    const [brief, setBrief] = useState(initialBrief);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const [rightCollapsed, setRightCollapsed] = useState(false);
    const [activeTab, setActiveTab] = useState("checklist");
    const [adding, setAdding] = useState(false);
    const [newDeliverable, setNewDeliverable] = useState("");
    const [newEvidence, setNewEvidence] = useState("");
    const [editingIndex, setEditingIndex] = useState(-1);
    const [editValue, setEditValue] = useState("");
    const [editEvidence, setEditEvidence] = useState("");
    const [saving, setSaving] = useState(false);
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
        try { localStorage.setItem(historyStorageKey, JSON.stringify(history)); }
        catch { /* Activity remains available for this page session. */ }
    }, [history, historyStorageKey]);

    useEffect(() => {
        if (initialBrief || !briefId) return undefined;
        let cancelled = false;
        fetch(`${API_BASE_URL}/api/v1/briefs/${briefId}`)
            .then(async (response) => {
                const result = await response.json().catch(() => ({}));
                if (!response.ok) throw new Error(result.detail || `Request failed (${response.status})`);
                return result;
            })
            .then((result) => { if (!cancelled) setBrief(result); })
            .catch((fetchError) => { if (!cancelled) setError(fetchError.message); });
        return () => { cancelled = true; };
    }, [briefId, initialBrief]);

    const data = brief || exampleBrief;
    const readiness = useMemo(() => readinessFor(data), [data]);
    const deliverables = data.deliverables || [];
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
        const updatedBrief = { ...data, deliverables: nextItems, confirmed_requirements: nextRequirements };
        setBrief(updatedBrief);
        setEditedBrief("");
        if (activityTitle) recordActivity(activityTitle, activityAction);
        if (!briefId || !data.version) return;
        setSaving(true);
        try {
            const response = await fetch(`${API_BASE_URL}/api/v1/briefs/${briefId}`, {
                method: "PATCH",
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
            setSaving(false);
        }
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
        if (!title) return;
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
        if (!title) return;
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
        persistDeliverables(next, title, previousTitle === title ? "updated" : `renamed from “${previousTitle}”`, nextRequirements);
        setEditingIndex(-1);
        setEditValue("");
        setEditEvidence("");
    }

    function removeDeliverable(index) {
        const item = deliverables[index];
        const nextRequirements = (data.confirmed_requirements || []).filter((requirement) => requirement.requirement !== item.title);
        persistDeliverables(deliverables.filter((_, itemIndex) => itemIndex !== index), item.title, "removed from the checklist", nextRequirements);
        setEditingIndex(-1);
    }

    async function saveBrief() {
        const [titleLine, ...body] = briefDraft.split("\n");
        const title = titleLine.trim() || data.title;
        const nextText = body.join("\n").trim();
        setBrief({ ...data, title });
        setEditedBrief(nextText);
        setEditingBrief(false);
        if (briefId && data.version) {
            try {
                const response = await fetch(`${API_BASE_URL}/api/v1/briefs/${briefId}`, {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ version: data.version, title }),
                });
                const result = await response.json().catch(() => ({}));
                if (!response.ok) throw new Error(result.detail || "Could not save the brief.");
                setBrief(result);
                setNotice("Brief title saved. Your edited summary is kept in this view.");
            } catch (saveError) {
                setNotice(`${saveError.message} Your edit remains on this page.`);
            }
        } else {
            setNotice("Brief updated for this session.");
        }
    }

    async function copyQuestions() {
        const questions = (data.client_questions || []).map((item, index) => `${String(index + 1).padStart(2, "0")}  ${item.question}`).join("\n");
        await copyText(questions, "Clarification questions copied.");
    }

    return (
        <main className="dashboard-page">
            <div className="workspace-bar">
                <div className="window-dots" aria-hidden="true"><i /><i /><i /></div>
                <div className="breadcrumbs"><span>BriefReady</span><i className="bi bi-chevron-right" /><span>Workspace</span><i className="bi bi-chevron-right" /><strong>{data.title || "Project brief"}</strong></div>
                <div className="workspace-avatar" title="Workspace">B</div>
            </div>

            <header className="dashboard-heading">
                <div><span className="dash-kicker">PROJECT WORKSPACE</span><h1>{data.title || "Project brief"}</h1><p>Shape the proposed scope, confirm deliverables, and keep the brief current.</p></div>
                <div className="dashboard-heading-actions">
                    <div className="project-state"><span />{briefId ? (!brief && !error ? "Loading brief" : "Saved project") : "Example project"}</div>
                    <button className="panel-toggle" type="button" onClick={() => setRightCollapsed((value) => !value)} aria-expanded={!rightCollapsed} aria-label={rightCollapsed ? "Expand review sidebar" : "Collapse review sidebar"}><i className={`bi ${rightCollapsed ? "bi-layout-sidebar-inset-reverse" : "bi-layout-sidebar-inset"}`} />{rightCollapsed ? "Show review" : "Hide review"}</button>
                </div>
            </header>

            {error && <div className="dashboard-alert" role="alert"><i className="bi bi-exclamation-circle" />Could not load this brief: {error}</div>}
            {notice && <div className="dashboard-toast" role="status"><i className="bi bi-check-circle" />{notice}<button type="button" onClick={() => setNotice("")} aria-label="Dismiss notification"><i className="bi bi-x-lg" /></button></div>}

            <section className={`dashboard-grid${rightCollapsed ? " right-sidebar-collapsed" : ""}`} aria-label="Project brief workspace">
                <div className="dashboard-column dashboard-column-main">
                    <article className="dash-card request-card">
                        <div className="card-heading"><span className="card-icon"><i className="bi bi-chat-left-quote" /></span><h2>Original request</h2><button className="icon-button" type="button" aria-label="Copy original request" onClick={() => copyText(data.original_request || "", "Original request copied.")}><i className="bi bi-copy" /></button></div>
                        <blockquote>“{data.original_request || "No original request was saved with this brief."}”</blockquote>
                        <span className="source-note"><i className="bi bi-shield-check" /> Original wording preserved as source evidence</span>
                    </article>
                    <article className="dash-card">
                        <div className="card-heading">
                            <h2>What the customer provided</h2>
                        </div>
                        {data.confirmed_requirements?.length ? (
                            <ul>
                                {data.confirmed_requirements.map(({ requirement, source_quote }, index) => (
                                    <li key={index}>
                                        <strong>{requirement}</strong>
                                        <div><q>{source_quote}</q></div>
                                    </li>
                                ))}
                            </ul>
                        ) : (
                            <p className="empty-state">No confirmed requirements yet.</p>
                        )}
                    </article>

                    <article className="dash-card checklist-card">
                        <div className="checklist-title-row">
                            <div className="checklist-title"><span className="card-icon"><i className="bi bi-list-check" /></span><div><span className="checklist-kicker">SUGGESTED SCOPE</span><h2>Deliverables checklist</h2><p>Edit the proposed work, confirm scope, then track delivery.</p></div></div>
                            <div className="checklist-header-actions"><span className="completion-count">{completedCount}<span> / {deliverables.length} done</span></span><div className="checklist-tabs" role="tablist" aria-label="Checklist views"><button type="button" role="tab" aria-selected={activeTab === "checklist"} className={activeTab === "checklist" ? "active" : ""} onClick={() => setActiveTab("checklist")}><i className="bi bi-list-check" />Checklist</button><button type="button" role="tab" aria-selected={activeTab === "activity"} className={activeTab === "activity" ? "active" : ""} onClick={() => setActiveTab("activity")}><i className="bi bi-clock-history" />History <span>{history.length}</span></button></div></div>
                        </div>
                        <div className="checklist-progress" aria-label={`${completedCount} of ${deliverables.length} deliverables completed`}><span style={{ width: `${deliverables.length ? (completedCount / deliverables.length) * 100 : 0}%` }} /></div>

                        {activeTab === "checklist" ? <>
                            <div className="deliverables-table-head"><span>Deliverable</span><span>Scope status</span><span>Actions</span></div>
                            <ul className="deliverables-list">
                                {deliverables.map((item, index) => <li key={`${item.title}-${index}`} className={item.completed ? "is-complete" : ""}>
                                    <div className="deliverable-main"><label className="check-control"><input type="checkbox" checked={Boolean(item.completed)} onChange={() => toggleComplete(index)} aria-label={`Mark ${item.title} ${item.completed ? "not done" : "done"}`} /><span className="custom-box"><i className="bi bi-check2" /></span></label>
                                        {editingIndex === index ? <div className="deliverable-edit-fields"><input className="deliverable-edit-input" value={editValue} autoFocus onChange={(event) => setEditValue(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") saveDeliverableEdit(index); if (event.key === "Escape") setEditingIndex(-1); }} aria-label="Edit deliverable name" /><input className="deliverable-edit-input evidence-input" value={editEvidence} onChange={(event) => setEditEvidence(event.target.value)} placeholder="Exact source phrase (optional)" aria-label="Source evidence from original request" /></div> : <div className="deliverable-copy"><span className="deliverable-title">{item.title}</span>{item.source_quote && <small>Source: “{item.source_quote}”</small>}</div>}
                                    </div>
                                    <select className={`scope-select ${item.status === "confirmed" ? "is-confirmed" : "is-proposed"}`} value={item.status === "confirmed" ? "confirmed" : "needs_clarification"} onChange={(event) => changeScope(index, event.target.value)} aria-label={`Scope status for ${item.title}`}><option value="needs_clarification">Suggested</option><option value="confirmed">Confirmed in scope</option></select>
                                    <div className="deliverable-actions">{editingIndex === index ? <><button type="button" className="row-action save-row" onClick={() => saveDeliverableEdit(index)} aria-label="Save deliverable"><i className="bi bi-check2" /></button><button type="button" className="row-action" onClick={() => { setEditingIndex(-1); setEditValue(""); setEditEvidence(""); }} aria-label="Cancel edit"><i className="bi bi-x-lg" /></button></> : <><button type="button" className="row-action" onClick={() => { setEditingIndex(index); setEditValue(item.title); setEditEvidence(item.source_quote || ""); }} aria-label={`Edit ${item.title}`}><i className="bi bi-pencil" /></button><button type="button" className="row-action delete-row" onClick={() => removeDeliverable(index)} aria-label={`Remove ${item.title}`}><i className="bi bi-trash3" /></button></>}</div>
                                </li>)}
                                {!deliverables.length && <li className="checklist-empty">No deliverables yet. Add the first item below.</li>}
                            </ul>
                            {adding ? <form className="add-deliverable-form" onSubmit={addDeliverable}><div className="add-fields"><label htmlFor="new-deliverable">Deliverable name<input id="new-deliverable" autoFocus value={newDeliverable} onChange={(event) => setNewDeliverable(event.target.value)} placeholder="For example, Product page" /></label><label htmlFor="new-evidence">Source phrase<input id="new-evidence" value={newEvidence} onChange={(event) => setNewEvidence(event.target.value)} placeholder="Exact wording from the request" /></label></div><button className="button button-primary" type="submit" disabled={!newDeliverable.trim()}>Add item</button><button className="button button-quiet" type="button" onClick={() => { setAdding(false); setNewDeliverable(""); setNewEvidence(""); }}>Cancel</button></form> : <button className="add-deliverable-button" type="button" onClick={() => setAdding(true)}><i className="bi bi-plus-lg" />Add deliverable</button>}
                            <div className="checklist-footnote"><i className="bi bi-info-circle" />Suggested items are editable. Confirm scope before sharing with the client.{saving && <span className="saving-label">Saving…</span>}</div>
                        </> : <div className="checklist-history-panel">{history.length ? <ol className="history-list">{history.map((entry) => <li key={entry.id}><span className="history-dot"><i className="bi bi-check2" /></span><div><strong>{entry.title}</strong><p>{entry.action}</p><time>{entry.at}</time></div></li>)}</ol> : <div className="history-empty"><span className="empty-history-icon"><i className="bi bi-clock-history" /></span><strong>Checklist activity will appear here</strong><p>Add, edit, confirm, or check a deliverable to start the history.</p></div>}</div>}
                    </article>

                    <article className="dash-card brief-card">
                        <div className="card-heading"><span className="card-icon"><i className="bi bi-file-earmark-text" /></span><div><span className="section-eyebrow">LIVE PROJECT SUMMARY</span><h2>Editable project brief</h2></div><span className="draft-badge"><i className="bi bi-pencil" />Draft</span></div>
                        {editingBrief ? <label className="brief-editor-label" htmlFor="brief-editor">Edit the title and project summary<textarea id="brief-editor" className="brief-editor" value={briefDraft} onChange={(event) => setBriefDraft(event.target.value)} rows={8} /></label> : <div className="brief-copy">{briefText.split("\n\n").map((part, index) => <p key={`${index}-${part}`} className={index === 0 ? "brief-lead" : ""}>{part}</p>)}</div>}
                        <div className="brief-actions">{editingBrief ? <><button className="button button-primary" type="button" onClick={saveBrief}>Save brief</button><button className="button button-quiet" type="button" onClick={() => setEditingBrief(false)}>Cancel</button></> : <><button className="button button-secondary" type="button" onClick={() => { setBriefDraft(briefText); setEditingBrief(true); }}><i className="bi bi-pencil" />Edit brief</button><button className="button button-primary" type="button" onClick={() => copyText(briefText, "Project brief copied.")}><i className="bi bi-copy" />Copy brief</button></>}</div>
                    </article>
                </div>

                {!rightCollapsed && <aside className="dashboard-column dashboard-column-side" aria-label="Brief review">
                    <article className="dash-card score-card"><div className="readiness-ring-wrap"><ReadinessRing value={readiness} /><div className="readiness-copy"><span className="eyebrow">BRIEF READINESS</span><strong>{openCount ? `${openCount} open decisions` : "Ready to share"}</strong><p>Calculated from confirmed, unclear, and missing requirements.</p><small>{data.missing_decisions?.length || 0} missing <span>·</span> {data.unclear_wording?.length || 0} unclear</small></div></div></article>

                    <article className="dash-card suggestions-card edit-suggestions-card"><div className="card-heading"><span className="card-icon"><i className="bi bi-lightbulb" /></span><div><span className="section-eyebrow">NEEDS ATTENTION</span><h2>what still need a decission</h2></div><span className="count-badge">{openCount}</span></div>
                        <div className="suggestion-list">{(data.unclear_wording || []).map((item, index) => <div className="suggestion-item" key={`unclear-${index}`}><StatusPill kind="unclear">Clarify</StatusPill><div><strong>{item.quote}</strong><p>{item.reason}</p></div></div>)}{(data.missing_decisions || []).map((item, index) => <div className="suggestion-item" key={`missing-${index}`}><StatusPill kind="missing">Add detail</StatusPill><div><strong>{item.topic}</strong><p>{item.description}</p></div></div>)}{!openCount && <p className="empty-state">No open suggestions.</p>}</div>
                    </article>
                    <article className="dash-card suggestions-card">
                        <div className="card-heading">
                            <span className="card-icon">
                                <i className="bi bi-lightbulb" aria-hidden="true" />
                            </span>
                            <h2>Recommended ideas</h2>
                        </div>

                        {data.recommended_ideas?.length ? (
                            <ul className="list-unstyled mb-0">
                                {data.recommended_ideas.map(({ title, reason }, index) => (
                                    <li key={index} className="mb-3">
                                        <strong>{title}</strong>
                                        <p className="mb-0">{reason}</p>
                                    </li>
                                ))}
                            </ul>
                        ) : (
                            <p className="empty-state">No recommendations for this brief yet.</p>
                        )}
                    </article>
                    <article className="dash-card questions-card"><div className="card-heading"><span className="card-icon"><i className="bi bi-patch-question" /></span><div><span className="section-eyebrow">CLIENT FOLLOW-UP</span><h2>Clarification questions</h2></div><span className="count-badge">{data.client_questions?.length || 0}</span></div>
                        <ol className="questions-list">{(data.client_questions || []).map((item, index) => <li key={`${item.related_topic}-${index}`}><span className="question-number">{String(index + 1).padStart(2, "0")}</span><div><p>{item.question}</p><small>{item.related_topic}</small></div></li>)}</ol>
                        {!data.client_questions?.length && <p className="empty-state">No clarification questions yet.</p>}
                        <button className="button button-secondary copy-questions" type="button" onClick={copyQuestions} disabled={!data.client_questions?.length}><i className="bi bi-copy" />Copy questions</button>
                    </article>
                </aside>}
            </section>
            <footer className="dashboard-footer"><span><i className="bi bi-stars" />AI identifies. You confirm.</span><span>Review the brief before sharing it.</span></footer>
        </main>
    );
}
