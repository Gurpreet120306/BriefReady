import { useEffect, useRef, useState } from "react";
import { MAX_REQUEST_LENGTH, requestGeneratedBrief } from "./briefApi";

import { formatBriefRequest, questionKey } from "./briefClarifications";

function nextQuestion(brief, turns) {
    const handled = new Set(turns.map(({ question }) => questionKey(question)));
    const questions = Array.isArray(brief.client_questions) ? brief.client_questions : [];
    return questions.find((item) => (
        typeof item?.question === "string" && item.question.trim() && !handled.has(questionKey(item.question))
    ))?.question.trim();
}

export default function GuidedIntake({ initialBrief, projectRequest, onOpenBrief, onBack }) {
    const [brief, setBrief] = useState(initialBrief);
    const [turns, setTurns] = useState([]);
    const [answer, setAnswer] = useState("");
    const [pending, setPending] = useState(false);
    const [error, setError] = useState("");
    const questionLabel = useRef(null);
    const completedHeading = useRef(null);
    const activeRequest = useRef(null);
    const question = nextQuestion(brief, turns);
    const answered = turns.filter((turn) => turn.answer);

    useEffect(() => {
        (questionLabel.current || completedHeading.current)?.focus();
    }, [question]);

    useEffect(() => () => activeRequest.current?.abort(), []);

    async function saveAnswer(openAfterward) {
        if (activeRequest.current) return;
        const text = answer.trim();
        if (!question || !text) {
            if (openAfterward) onOpenBrief(brief);
            return;
        }

        const nextTurns = [...turns, { question, answer: text }];
        const request = formatBriefRequest(projectRequest, nextTurns.filter((turn) => turn.answer));
        if (request.length > MAX_REQUEST_LENGTH) {
            setError("The request and answers exceed 20,000 characters. Shorten your current answer to continue.");
            return;
        }

        const controller = new AbortController();
        activeRequest.current = controller;
        setPending(true);
        setError("");
        try {
            const revised = await requestGeneratedBrief(request, controller.signal);
            if (controller.signal.aborted) return;
            if (openAfterward) {
                onOpenBrief(revised);
            } else {
                setBrief(revised);
                setTurns(nextTurns);
                setAnswer("");
            }
        } catch (err) {
            if (!controller.signal.aborted) setError(err.message);
        } finally {
            if (!controller.signal.aborted) setPending(false);
            activeRequest.current = null;
        }
    }

    function skipQuestion() {
        setTurns((current) => [...current, { question, answer: "" }]);
        setError("");
    }

    return (
        <section className="guided-intake" aria-labelledby="guided-intake-title">
            <header className="guided-intake-header">
                <h2 id="guided-intake-title">AI-guided intake</h2>
                {question && <span>Question {turns.length + 1}</span>}
            </header>
            {question ? (
                <form onSubmit={(event) => { event.preventDefault(); saveAnswer(false); }} aria-busy={pending}>
                    <label className="guided-question" htmlFor="guided-answer" ref={questionLabel} tabIndex={-1}>{question}</label>
                    <textarea
                        id="guided-answer"
                        rows={3}
                        value={answer}
                        maxLength={MAX_REQUEST_LENGTH}
                        onChange={(event) => setAnswer(event.target.value)}
                        placeholder="Type your answer"
                        disabled={pending}
                    />
                    {error && <p className="create-error" role="alert">{error}</p>}
                    <div className="intake-actions">
                        <button type="submit" className="hero-button hero-button-primary" disabled={!answer.trim() || pending}>Save answer and continue</button>
                        <button type="button" className="hero-button hero-button-outline" onClick={skipQuestion} disabled={Boolean(answer.trim()) || pending}>Skip question</button>
                        <button type="button" className="hero-button hero-button-outline" onClick={() => saveAnswer(true)} disabled={pending}>{answer.trim() ? "Save and open brief" : "Open brief"}</button>
                    </div>
                </form>
            ) : (
                <>
                    <p className="guided-intake-note" tabIndex={-1} ref={completedHeading}>There are no more suggested questions. Your brief is ready to review.</p>
                    <div className="intake-actions">
                        <button type="button" className="hero-button hero-button-primary" onClick={() => onOpenBrief(brief)}>Open brief</button>
                    </div>
                </>
            )}
            {pending && <p className="intake-progress" role="status"><span className="button-spinner" aria-hidden="true" />Updating your brief and follow-up questions…</p>}
            {answered.length > 0 && (
                <details className="guided-review">
                    <summary>Review answers ({answered.length})</summary>
                    <dl>
                        {answered.map(({ question: prompt, answer: response }) => (
                            <div key={prompt}><dt>{prompt}</dt><dd>{response}</dd></div>
                        ))}
                    </dl>
                </details>
            )}
            <button type="button" className="example-fill" onClick={onBack} disabled={pending}><i className="bi bi-arrow-left" aria-hidden="true" />Back to request</button>
        </section>
    );
}
