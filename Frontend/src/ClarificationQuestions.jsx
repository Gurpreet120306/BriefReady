import { BookFlipIcon } from "./LoadingBook";
import { useEffect, useRef, useState } from "react";
import { MAX_REQUEST_LENGTH } from "./briefApi";
import { formatBriefRequest, questionKey } from "./briefClarifications";
import { INTAKE_QUESTION_LIMIT, questionsForIntake } from "./intakePreferences";
import ClientQuestionShortlist from "./ClientQuestionShortlist";
import { prioritizeClientQuestions } from "./clientQuestions";

const QUESTIONS_PER_BATCH = 3;
const REVISION_CONTEXT = new Set(["requested brief changes", "current project brief"]);

function readAnswers(storageKey) {
    try {
        const saved = JSON.parse(localStorage.getItem(storageKey) || "{}");
        return Object.fromEntries(Object.entries(saved).filter(([, answer]) => typeof answer === "string"));
    } catch {
        return {};
    }
}

export default function ClarificationQuestions({ briefId, exampleStorageKey, items, technicalLevel, originalRequest, priorAnswers, onRevise, focusedQuestion }) {
    const storageKey = `briefready-clarification-answers-${briefId || exampleStorageKey}`;
    const [answers, setAnswers] = useState(() => readAnswers(storageKey));
    const [drafts, setDrafts] = useState({});
    const [generatedKeys, setGeneratedKeys] = useState([]);
    const [showHistory, setShowHistory] = useState(false);
    const [generationStatus, setGenerationStatus] = useState("");
    const [status, setStatus] = useState("");
    const [storageError, setStorageError] = useState(false);
    const [revisionError, setRevisionError] = useState("");
    const [revising, setRevising] = useState(false);
    const focusedField = useRef(null);

    const priorQuestionKeys = new Set(priorAnswers.map(({ question }) => questionKey(question)));
    const recordedQuestions = priorAnswers.filter(({ question }) => !REVISION_CONTEXT.has(questionKey(question)));
    const unansweredItems = prioritizeClientQuestions(questionsForIntake(items, technicalLevel))
        .filter(({ question }) => !priorQuestionKeys.has(questionKey(question)));
    const remainingLimit = Math.max(0, INTAKE_QUESTION_LIMIT - recordedQuestions.length);
    const uniqueQuestions = new Map(unansweredItems.map((item) => [JSON.stringify([item.question, item.related_topic]), item]));
    const editableQuestions = [...uniqueQuestions].slice(0, technicalLevel ? remainingLimit : uniqueQuestions.size);
    const answered = editableQuestions.filter(([key]) => answers[key]);
    const shortlist = unansweredItems.filter((item) => !answers[JSON.stringify([item.question, item.related_topic])]);
    const history = [
        ...answered.filter(([, item]) => item.question !== focusedQuestion),
        ...recordedQuestions.map(({ question, answer }) => [`answered:${questionKey(question)}`, { question, recordedAnswer: answer }]),
    ];
    const generated = new Set(generatedKeys);
    const visibleQuestions = editableQuestions.filter(([key, item]) =>
        item.question === focusedQuestion || (generated.has(key) && !answers[key]));
    const nextBatch = editableQuestions.filter(([key]) => !generated.has(key) && !answers[key]).slice(0, QUESTIONS_PER_BATCH);
    const questionCount = editableQuestions.length + recordedQuestions.length;
    const hasChanges = editableQuestions.some(([key]) => (
        drafts[key] !== undefined && drafts[key].trim() !== (answers[key] || "")
    ));

    useEffect(() => {
        if (!focusedQuestion || !focusedField.current) return;
        focusedField.current.open = true;
        focusedField.current.querySelector("textarea")?.focus();
    }, [focusedQuestion]);

    function generateQuestions() {
        if (!nextBatch.length) return;
        setGeneratedKeys((current) => [...new Set([...current, ...nextBatch.map(([key]) => key)])]);
        setGenerationStatus(`${nextBatch.length} ${nextBatch.length === 1 ? "question" : "questions"} added.`);
    }

    async function saveAndRevise(event) {
        event.preventDefault();
        if (revising) return;
        if (!hasChanges && !answered.length) return;

        const nextAnswers = { ...answers };
        for (const [key] of editableQuestions) {
            if (drafts[key] === undefined) continue;
            const answer = drafts[key].trim();
            if (answer) nextAnswers[key] = answer;
            else delete nextAnswers[key];
        }

        setRevisionError("");
        if (hasChanges) {
            setAnswers(nextAnswers);
            setDrafts({});
            try {
                localStorage.setItem(storageKey, JSON.stringify(nextAnswers));
                setStorageError(false);
                setStatus("Answers saved in this browser.");
            } catch {
                setStorageError(true);
                setStatus("");
            }
        }

        const responses = editableQuestions.flatMap(([key, { question }]) => (
            nextAnswers[key] ? [{ question, answer: nextAnswers[key] }] : []
        ));
        const request = formatBriefRequest(originalRequest, [...priorAnswers, ...responses], technicalLevel);
        if (request.length > MAX_REQUEST_LENGTH) {
            setRevisionError("The request and answers exceed 20,000 characters. Shorten your answers and try again.");
            return;
        }

        try {
            setRevising(true);
            setStatus(briefId ? "Saving answers to the project…" : "Turning your answers into brief instructions…");
            await onRevise(responses);
            setStatus(briefId ? "Answers saved to the project." : "Brief updated in this browser.");
        } catch (error) {
            setStatus("");
            setRevisionError(error.message || "Could not update the brief. Please retry.");
        } finally {
            setRevising(false);
        }
    }

    function renderQuestion([key, item]) {
        return (
            <details className="clarification-field" key={key}
                ref={item.question === focusedQuestion && item.recordedAnswer === undefined ? focusedField : null}>
                <summary>
                    <span>{item.question}</span>
                    <span className="clarification-toggle" aria-hidden="true">
                        <i className="bi bi-plus-lg question-plus" />
                        <i className="bi bi-dash-lg question-minus" />
                    </span>
                </summary>
                {item.recordedAnswer !== undefined ? (
                    <p className="clarification-recorded-answer">{item.recordedAnswer}</p>
                ) : (
                    <textarea
                        disabled={revising}
                        aria-label={item.question}
                        rows={1}
                        value={drafts[key] ?? answers[key] ?? ""}
                        onChange={(event) => {
                            const value = event.target.value;
                            setDrafts((current) => ({ ...current, [key]: value }));
                            setStatus("");
                        }}
                    />
                )}
            </details>
        );
    }

    return (
        <article className="dash-card questions-card" aria-labelledby="clarification-questions">
            <form className="clarification-form" onSubmit={saveAndRevise} aria-labelledby="clarification-questions">
                <div className="questions-header">
                    <div>
                        <div className="card-heading">
                            <span className="card-icon"><i className="bi bi-patch-question" aria-hidden="true" /></span>
                            <h2 id="clarification-questions" tabIndex={-1}>Clarification questions</h2>
                        </div>
                        {questionCount > 0 && (
                            <p className="questions-note">
                                <span className="completion-count">{history.length}<span> / {questionCount} answered</span></span>
                                {hasChanges && " · Unsaved changes"}
                            </p>
                        )}
                    </div>
                    {questionCount > 0 && (
                        <div className="questions-controls">
                            {editableQuestions.length > 0 && (
                                <button className="button button-primary" type="button" aria-controls="current-clarification-questions"
                                    onClick={generateQuestions} disabled={!nextBatch.length}>
                                    {nextBatch.length
                                        ? `Generate ${nextBatch.length} ${nextBatch.length === 1 ? "question" : "questions"}`
                                        : "No new questions"}
                                </button>
                            )}
                            <button className="button button-secondary" type="button" aria-expanded={showHistory}
                                aria-controls="answered-clarification-questions" onClick={() => setShowHistory((open) => !open)}>
                                {showHistory ? "Hide answered questions" : "View answered questions"} ({history.length})
                            </button>
                        </div>
                    )}
                </div>
                <ClientQuestionShortlist questions={shortlist} />
                {questionCount === 0 ? <p className="empty-state">No clarification questions for this brief.</p> : (
                    <>
                        <span className="visually-hidden" role="status">{generationStatus}</span>
                        <div id="current-clarification-questions" className="clarification-fields" hidden={!visibleQuestions.length}>
                            <p className="questions-note">You can leave any question blank.</p>
                            {visibleQuestions.map(renderQuestion)}
                        </div>
                        <section id="answered-clarification-questions" className="clarification-history"
                            aria-labelledby="answered-clarification-heading" hidden={!showHistory}>
                            <h3 id="answered-clarification-heading">Answered questions</h3>
                            {history.length > 0 ? (
                                <div className="clarification-fields">{history.map(renderQuestion)}</div>
                            ) : <p className="questions-note">No answers saved yet.</p>}
                        </section>
                        {status && <p className="questions-note" role="status">{status}</p>}
                        {storageError && <p className="questions-error" role="alert">Browser storage is unavailable. Answers stay in this tab until you leave or reload.</p>}
                        {revisionError && <p className="questions-error" role="alert">{revisionError}</p>}
                        {(visibleQuestions.length > 0 || answered.length > 0) && <div className="questions-footer">
                            <button className="button button-primary" type="submit" disabled={revising || (!hasChanges && !answered.length)}>
                                {revising && <BookFlipIcon />}{revising ? "Revising…" : "Save and revise brief"}
                            </button>
                        </div>}
                    </>
                )}
            </form>
        </article>
    );
}
