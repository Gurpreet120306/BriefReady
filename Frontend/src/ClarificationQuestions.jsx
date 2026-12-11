import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { MAX_REQUEST_LENGTH, requestGeneratedBrief } from "./briefApi";
import { formatBriefRequest, questionKey } from "./briefClarifications";

const QUESTIONS_PER_PAGE = 5;

function readAnswers(storageKey) {
    try {
        const saved = JSON.parse(localStorage.getItem(storageKey) || "{}");
        return Object.fromEntries(Object.entries(saved).filter(([, answer]) => typeof answer === "string"));
    } catch {
        return {};
    }
}

export default function ClarificationQuestions({ briefId, items, originalRequest, priorAnswers }) {
    const navigate = useNavigate();
    const { state } = useLocation();
    const storageKey = `briefready-clarification-answers-${briefId || "example"}`;
    const [answers, setAnswers] = useState(() => readAnswers(storageKey));
    const [drafts, setDrafts] = useState({});
    const [page, setPage] = useState(0);
    const [status, setStatus] = useState("");
    const [storageError, setStorageError] = useState(false);
    const [revisionError, setRevisionError] = useState("");
    const [revising, setRevising] = useState(false);
    const heading = useRef(null);
    const revisionRequest = useRef(null);

    const priorQuestionKeys = new Set(priorAnswers.map(({ question }) => questionKey(question)));
    const unansweredItems = items.filter(({ question }) => !priorQuestionKeys.has(questionKey(question)));
    const editableQuestions = [...new Map(unansweredItems.map((item) => [JSON.stringify([item.question, item.related_topic]), item]))];
    const questions = [
        ...editableQuestions,
        ...priorAnswers.map(({ question, answer }) => [`answered:${questionKey(question)}`, { question, recordedAnswer: answer }]),
    ];
    const pageCount = Math.ceil(questions.length / QUESTIONS_PER_PAGE);
    const currentPage = Math.min(page, Math.max(0, pageCount - 1));
    const firstIndex = currentPage * QUESTIONS_PER_PAGE;
    const visibleQuestions = questions.slice(firstIndex, firstIndex + QUESTIONS_PER_PAGE);
    const answered = editableQuestions.filter(([key]) => answers[key]);
    const hasChanges = editableQuestions.some(([key]) => (
        drafts[key] !== undefined && drafts[key].trim() !== (answers[key] || "")
    ));

    useEffect(() => {
        if (state?.focusClarifications) heading.current?.focus();
    }, [state?.focusClarifications]);

    useEffect(() => () => revisionRequest.current?.abort(), []);

    function showPage(nextPage) {
        setPage(nextPage);
        heading.current?.focus();
    }

    function saveAnswers(event) {
        event.preventDefault();
        if (!hasChanges || revising) return;

        const nextAnswers = { ...answers };
        for (const [key] of editableQuestions) {
            if (drafts[key] === undefined) continue;
            const answer = drafts[key].trim();
            if (answer) nextAnswers[key] = answer;
            else delete nextAnswers[key];
        }

        setAnswers(nextAnswers);
        setDrafts({});
        setRevisionError("");
        try {
            localStorage.setItem(storageKey, JSON.stringify(nextAnswers));
            setStorageError(false);
            setStatus("Answers saved in this browser.");
        } catch {
            setStorageError(true);
            setStatus("");
        }
    }

    async function reviseBrief() {
        if (hasChanges) {
            setRevisionError("Save your changes before generating a revised brief.");
            return;
        }

        const responses = answered.map(([key, item]) => ({ question: item.question, answer: answers[key] }));
        const request = formatBriefRequest(originalRequest, [...priorAnswers, ...responses]);
        if (request.length > MAX_REQUEST_LENGTH) {
            setRevisionError("The request and answers exceed 20,000 characters. Shorten your answers and try again.");
            return;
        }

        const controller = new AbortController();
        revisionRequest.current = controller;
        setRevising(true);
        setRevisionError("");
        try {
            const revised = await requestGeneratedBrief(request, controller.signal);
            if (!controller.signal.aborted) {
                navigate(`/dashboard?id=${encodeURIComponent(revised.id)}`, {
                    state: { brief: revised, focusClarifications: true },
                });
            }
        } catch (error) {
            if (!controller.signal.aborted) setRevisionError(error.message);
        } finally {
            if (!controller.signal.aborted) setRevising(false);
            revisionRequest.current = null;
        }
    }

    return (
        <article className="dash-card questions-card" aria-labelledby="clarification-questions">
            <div className="card-heading">
                <span className="card-icon"><i className="bi bi-patch-question" aria-hidden="true" /></span>
                <h2 id="clarification-questions" ref={heading} tabIndex={-1}>Clarification questions</h2>
            </div>
            {questions.length === 0 ? <p className="empty-state">No clarification questions for this brief.</p> : (
                <form className="clarification-form" onSubmit={saveAnswers} aria-labelledby="clarification-questions">
                    <div className="clarification-status">
                        <p className="questions-note">
                            <span className="completion-count">
                                {answered.length + priorAnswers.length}<span> / {questions.length} answered</span>
                            </span>
                            {hasChanges && " · Unsaved changes"}
                        </p>
                        {editableQuestions.length > 0 && <p className="questions-note">You can leave any question blank.</p>}
                    </div>
                    <div className="clarification-fields">
                        {visibleQuestions.map(([key, item], index) => {
                            const fieldId = `clarification-answer-${firstIndex + index}`;
                            return (
                                <details className="clarification-field" key={key} open={item.recordedAnswer ? true : undefined}>
                                    <summary>
                                        <span id={`${fieldId}-label`}>{item.question}</span>
                                        <span className="clarification-toggle" aria-hidden="true">
                                            <i className="bi bi-plus-lg question-plus" />
                                            <i className="bi bi-dash-lg question-minus" />
                                        </span>
                                    </summary>
                                    {item.recordedAnswer ? (
                                        <p className="clarification-recorded-answer">{item.recordedAnswer}</p>
                                    ) : (
                                        <textarea
                                            id={fieldId}
                                            aria-labelledby={`${fieldId}-label`}
                                            rows={1}
                                            value={drafts[key] ?? answers[key] ?? ""}
                                            disabled={revising}
                                            onChange={(event) => {
                                                const value = event.target.value;
                                                setDrafts((current) => ({ ...current, [key]: value }));
                                                setStatus("");
                                            }}
                                        />
                                    )}
                                </details>
                            );
                        })}
                    </div>
                    {pageCount > 1 && (
                        <nav className="questions-pagination" aria-label="Clarification question pages">
                            <button className="button button-secondary" type="button" onClick={() => showPage(currentPage - 1)} disabled={currentPage === 0 || revising}>
                                <i className="bi bi-chevron-left" aria-hidden="true" />Previous
                            </button>
                            <span className="questions-note" role="status">Page {currentPage + 1} of {pageCount}</span>
                            <button className="button button-secondary" type="button" onClick={() => showPage(currentPage + 1)} disabled={currentPage === pageCount - 1 || revising}>
                                Next<i className="bi bi-chevron-right" aria-hidden="true" />
                            </button>
                        </nav>
                    )}
                    {status && <p className="questions-note" role="status">{status}</p>}
                    {revising && <p className="questions-note" role="status">Using your saved answers to create a new brief.</p>}
                    {storageError && <p className="questions-error" role="alert">Browser storage is unavailable. Answers stay in this tab until you leave or reload.</p>}
                    {revisionError && <p className="questions-error" role="alert">{revisionError}</p>}
                    {editableQuestions.length > 0 && <div className="questions-footer">
                        <button className="button button-primary" type="submit" disabled={!hasChanges || revising}>Save answers</button>
                        <button className="button button-secondary" type="button" onClick={reviseBrief} disabled={!answered.length || revising}>
                            {revising ? "Generating revised brief…" : "Generate revised brief"}
                        </button>
                    </div>}
                </form>
            )}
        </article>
    );
}
