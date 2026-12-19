import LoadingBook from "./LoadingBook";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import BriefEmail from "./BriefEmail";
import GuestSignupPrompt from "./GuestSignupPrompt";
import ClientQuestionShortlist from "./ClientQuestionShortlist";
import DeliverableBoard from "./DeliverableBoard";
import { WorkflowStatusMenu } from "./DeliverableMenus";
import ProjectDocuments from "./ProjectDocuments";
import { BOARD_STAGES, compareDeliverablePriority, nextDeveloperStage } from "./boardState";
import { prioritizeClientQuestions } from "./clientQuestions";
import { mergeClarifications, splitBriefRequest } from "./briefClarifications";
import { questionsForIntake } from "./intakePreferences";
import "./DeliverableBoard.css";

const changeCategories = {
    scope: "Scope",
    deadline: "Deadline",
    responsibility: "Responsibility",
    acceptance: "Acceptance criteria",
};

export function InvitationDetails({ code }) {
    const [copyStatus, setCopyStatus] = useState("");
    const url = new URL(`/dashboard/desk?invite=${encodeURIComponent(code)}`, window.location.origin).href;

    async function copy(value, label) {
        try {
            await navigator.clipboard.writeText(value);
            setCopyStatus(`${label} copied.`);
        } catch {
            setCopyStatus("Select and copy the text from the field.");
        }
    }

    return <div className="desk-invitation-details">
            <p>This invitation can be used once within 48 hours.</p>
            <label>Invitation link<input readOnly value={url} onFocus={(event) => event.target.select()} /></label>
            <label>Invitation code<input readOnly value={code} onFocus={(event) => event.target.select()} /></label>
            <div className="brief-actions">
                <button className="button button-secondary" type="button" onClick={() => copy(url, "Link")}>Copy link</button>
                <button className="button button-secondary" type="button" onClick={() => copy(code, "Code")}>Copy code</button>
            </div>
            {copyStatus && <p role="status">{copyStatus}</p>}
    </div>;
}

export function ProjectInvitation({ role, invite, disabled, actions }) {
    const [email, setEmail] = useState("");
    const [code, setCode] = useState("");
    return <section className="desk-invite-client" id="desk-invite" tabIndex={-1} aria-labelledby="desk-invite-title">
        <header className="desk-invite-heading">
            <h2 id="desk-invite-title">Invite a {role === "developer" ? "client" : "developer"}</h2>
            {actions}
        </header>
        <form className="desk-invite" onSubmit={(event) => {
            event.preventDefault();
            invite(email.trim(), ({ code: token }) => setCode(token || ""));
        }}>
            <label htmlFor="desk-invite-email">Restrict to an email address (optional)</label>
            <div><input id="desk-invite-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} disabled={disabled} />
                <button className="button button-secondary" type="submit" disabled={disabled}>Create invitation</button></div>
        </form>
        {code && <InvitationDetails key={code} code={code} />}
    </section>;
}

export function SharedProgress({ items, canUpdate, pending, onProgress, showBoard = false, waitsForClientReview = false, focusedItemId, workflow = false }) {
    const [view, setView] = useState(workflow && !focusedItemId ? "board" : "list");
    const [collapsedCards, setCollapsedCards] = useState({});
    const boardView = showBoard && view === "board";
    const focusedRow = useRef(null);
    const hasFocusedItem = Boolean(focusedItemId && items.some(({ id }) => id === focusedItemId));

    useEffect(() => {
        if (boardView || !hasFocusedItem) return;
        focusedRow.current?.focus({ preventScroll: true });
        focusedRow.current?.scrollIntoView({ block: "center" });
    }, [boardView, focusedItemId, hasFocusedItem]);

    function changeStage(index, stage) {
        const item = items[index];
        if (canUpdate && !pending && item && item.delivery !== stage &&
            (!waitsForClientReview || nextDeveloperStage(item.delivery) === stage)) onProgress(item.id, stage);
    }

    return <section className={boardView ? "desk-collaboration-section checklist-board-card" : "desk-collaboration-section"}>
        <h3>Deliverable progress</h3>
        {focusedItemId && !hasFocusedItem && <p role="status">This deliverable is no longer available.</p>}
        {showBoard && <div className="checklist-tabs" role="group" aria-label="Deliverable progress views">
            <button type="button" aria-pressed={view === "list"} onClick={() => setView("list")}>
                <i className="bi bi-list-check" aria-hidden="true" />List
            </button>
            <button type="button" aria-pressed={boardView} onClick={() => setView("board")}>
                <i className="bi bi-layout-three-columns" aria-hidden="true" />Board
            </button>
        </div>}
        {boardView ? <DeliverableBoard
            workflow={workflow}
            items={items.map((item) => ({ ...item, status: item.scope, completed: item.delivery === "done" }))}
            keys={items.map(({ id }) => id)}
            cards={Object.fromEntries(items.map(({ id, delivery }) => [
                id, { stage: delivery, collapsed: collapsedCards[id] },
            ]))}
            canChangeProgress={canUpdate}
            waitsForClientReview={waitsForClientReview}
            saving={pending}
            onMove={changeStage}
            onToggleCard={(id, collapsed) => setCollapsedCards((current) => ({ ...current, [id]: collapsed }))}
        /> : items.length ? <ul className="desk-rows">
            {items.map((item, index) => ({ item, index }))
                .sort((a, b) => compareDeliverablePriority(a.item, b.item)).map(({ item, index }) => (
                <li key={item.id} ref={item.id === focusedItemId ? focusedRow : null}
                    tabIndex={item.id === focusedItemId ? -1 : undefined}>
                    <div><strong>{item.title}</strong>{item.review_feedback && <small>Client feedback: {item.review_feedback}</small>}</div>
                    {canUpdate ? <WorkflowStatusMenu item={item} stage={item.delivery} saving={pending}
                        waitsForClientReview={waitsForClientReview} onSelect={(stage) => changeStage(index, stage)} />
                        : <span>{BOARD_STAGES.find(([stage]) => stage === item.delivery)?.[1] ?? "To do"}</span>}
                </li>
            ))}
        </ul> : <p>No deliverables have been added.</p>}
    </section>;
}

export default function SharedProject({ projectId, workspace, user, pending, canPost, post }) {
    const [category, setCategory] = useState("scope");
    const [proposal, setProposal] = useState("");
    const [topic, setTopic] = useState("");
    if (!workspace) return <section className="dash-card desk-panel"><LoadingBook>Waiting for the shared project…</LoadingBook></section>;

    const actor = String(user.id);
    const owner = workspace.owner;
    const memberName = (id) => workspace.members.find((member) => member.id === id)?.name || "Project member";
    const baseline = workspace.sharedBrief ?? workspace.brief;
    const { originalRequest, priorAnswers, technicalLevel } = splitBriefRequest(baseline?.original_request ?? "");
    const answers = mergeClarifications(priorAnswers, workspace.answers);
    const approved = workspace.changes.filter(({ status }) => status === "approved");
    const settledTopics = new Set(approved.map((change) => change.topic).filter(Boolean));
    const openDecisions = (baseline?.missing_decisions ?? []).filter((decision) => !settledTopics.has(decision.topic));
    const brief = { ...baseline, agreed_changes: approved, missing_decisions: openDecisions };
    const questions = prioritizeClientQuestions(
        questionsForIntake(baseline?.client_questions, technicalLevel).filter((question) => !settledTopics.has(question.related_topic)),
        answers,
    );
    const canUpdate = canPost && (owner === actor || user.role === "developer");
    return <article className="dash-card desk-panel desk-collaboration">
        <header className="desk-shared-heading">
            <div><h2>Shared project</h2><p>Review the brief, track progress, and agree on proposed changes.</p></div>
            <div className="brief-export-dock">
                <ProjectDocuments projectId={projectId} brief={brief} originalRequest={originalRequest} answers={answers} summary={baseline?.professional_draft} shared />
                {(owner === actor || user.role === "developer") && <BriefEmail projectId={projectId} brief={brief}
                    originalRequest={originalRequest} answers={answers} summary={baseline?.professional_draft} />}
            </div>
        </header>
        {owner === actor && <Link to={`?project=${encodeURIComponent(projectId)}#desk-invite`}>
            Invite a {user.role === "developer" ? "client" : "developer"}
        </Link>}
        <section className="desk-collaboration-section">
            <h3>{baseline?.title || "Project brief"}</h3>
            <p className="desk-shared-brief">{baseline?.professional_draft || originalRequest || "No brief summary is available."}</p>
            {answers.length > 0 && <>
                <h4>Answered clarifications</h4>
                <dl>{answers.map(({ question, answer }) => <div key={question}><dt>{question}</dt><dd>{answer}</dd></div>)}</dl>
            </>}
            {baseline?.confirmed_requirements?.length > 0 && <>
                <h4>Confirmed scope</h4>
                <ul>{baseline.confirmed_requirements.map(({ requirement }, index) => <li key={index}>{requirement}</li>)}</ul>
            </>}
        </section>
        <SharedProgress items={workspace.items} canUpdate={canUpdate && user.role === "developer"} pending={pending}
            waitsForClientReview
            onProgress={(target, stage) => post("progress", { action: "progress", target, stage }, undefined, "Progress updated.")} />
        <section className="desk-collaboration-section">
            <h3>Proposals and decisions</h3>
            {openDecisions.length > 0 && <ul>
                {openDecisions.map(({ topic, description }, index) => <li key={index}><strong>{topic}</strong> · {description}</li>)}
            </ul>}
            {user.is_guest ? <GuestSignupPrompt title="Sign in to propose changes" autoOpen={false}
                triggerLabel="Propose change" triggerClassName="button button-secondary">
                Sign in to propose changes or review decisions with project members.
            </GuestSignupPrompt> : <form className="desk-proposal-form" onSubmit={(event) => {
                event.preventDefault();
                if (!proposal.trim()) return;
                post("propose", { action: "propose", text: proposal.trim(), category, topic }, () => {
                    setProposal("");
                    setTopic("");
                }, "Proposal submitted for review.");
            }}>
                <label>Change type<select value={category} onChange={(event) => setCategory(event.target.value)}>
                    {Object.entries(changeCategories).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select></label>
                {openDecisions.length > 0 && <label>Open decision (optional)<select value={topic} onChange={(event) => setTopic(event.target.value)}>
                    <option value="">New change</option>
                    {openDecisions.map(({ topic }, index) => <option key={index} value={topic}>{topic}</option>)}
                </select></label>}
                <label>Proposed change<textarea value={proposal} onChange={(event) => setProposal(event.target.value)} rows={3}
                    maxLength={10000} required data-enter-newline /></label>
                <button type="submit" className="button button-primary" disabled={!canPost || pending || !proposal.trim()}>Propose change</button>
            </form>}
            <ul className="desk-proposal-list">
                {[...workspace.changes].reverse().map((change) => {
                    const reviewable = !user.is_guest && change.status === "pending" && change.proposer !== actor && (owner === actor || owner === change.proposer);
                    return <li key={change.id}>
                        <strong>{changeCategories[change.category] || "Scope"} · {change.status === "approved" ? "Agreed" : change.status === "rejected" ? "Declined" : "Pending review"}</strong>
                        <p>{change.text}</p>
                        <small>Proposed by {memberName(change.proposer)}{change.reviewer && ` · Reviewed by ${memberName(change.reviewer)}`}</small>
                        {reviewable && <div className="brief-actions">
                            <button type="button" className="button button-primary" disabled={!canPost || pending}
                                onClick={() => post("review", { action: "review", target: change.id, verdict: "approved" }, undefined, "Change added to the shared brief.")}>Approve</button>
                            <button type="button" className="button button-secondary" disabled={!canPost || pending}
                                onClick={() => post("review", { action: "review", target: change.id, verdict: "rejected" }, undefined, "Proposal declined.")}>Decline</button>
                        </div>}
                    </li>;
                })}
            </ul>
        </section>
        <section className="desk-collaboration-section">
            <ClientQuestionShortlist questions={questions} />
            <Link to={"/messages?project=" + encodeURIComponent(projectId)}>Ask a question in Messages</Link>
        </section>
    </article>;
}
