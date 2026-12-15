import { useEffect, useRef, useState } from "react";
import { MAX_REQUEST_LENGTH } from "./briefApi";

import { formatBriefRequest, questionKey } from "./briefClarifications";
import { INTAKE_QUESTION_LIMIT, questionsForIntake } from "./intakePreferences";

function nextQuestion(brief, turns, technicalLevel) {
    if (turns.length >= INTAKE_QUESTION_LIMIT) return undefined;
    const handled = new Set(turns.map(({ question }) => questionKey(question)));
    const questions = questionsForIntake(brief.client_questions, technicalLevel);
    return questions.find((item) => (
        !handled.has(questionKey(item.question))
    ))?.question.trim();
}

export default function GuidedIntake({ initialBrief, projectRequest, technicalLevel, onOpenBrief, onBack }) {
    const [turns, setTurns] = useState([]);
    const [answer, setAnswer] = useState("");
    const [error, setError] = useState("");
    const questionLabel = useRef(null);
    const completedHeading = useRef(null);
    const question = nextQuestion(initialBrief, turns, technicalLevel);
    const answered = turns.filter((turn) => turn.answer);

    useEffect(() => {
        (questionLabel.current || completedHeading.current)?.focus();
    }, [question]);

    function openBrief(responses) {
        try {
            onOpenBrief(initialBrief, responses);
        } catch {
            setError("Could not save your answers in this browser.");
        }
    }

    function saveAnswer(openAfterward) {
        const text = answer.trim();
        if (!question || !text) {
            if (openAfterward) openBrief(answered);
            return;
        }

        const nextTurns = [...turns, { question, answer: text }];
        const responses = nextTurns.filter((turn) => turn.answer);
        if (formatBriefRequest(projectRequest, responses, technicalLevel).length > MAX_REQUEST_LENGTH) {
            setError("The request and answers exceed 20,000 characters. Shorten your current answer to continue.");
            return;
        }

        if (openAfterward) {
            openBrief(responses);
        } else {
            setTurns(nextTurns);
            setAnswer("");
            setError("");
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
                {question && <span>Question {turns.length + 1} · Up to {INTAKE_QUESTION_LIMIT}</span>}
            </header>
            {question ? (
                <form onSubmit={(event) => { event.preventDefault(); saveAnswer(false); }}>
                    <label className="guided-question" htmlFor="guided-answer" ref={questionLabel} tabIndex={-1}>{question}</label>
                    <textarea
                        id="guided-answer"
                        rows={3}
                        value={answer}
                        maxLength={MAX_REQUEST_LENGTH}
                        onChange={(event) => setAnswer(event.target.value)}
                        placeholder="Type your answer"
                    />
                    <div className="intake-actions">
                        <button type="submit" className="hero-button hero-button-primary" disabled={!answer.trim()}>Save answer and continue</button>
                        <button type="button" className="hero-button hero-button-outline" onClick={skipQuestion} disabled={Boolean(answer.trim())}>Skip question</button>
                        <button type="button" className="hero-button hero-button-outline" onClick={() => saveAnswer(true)}>{answer.trim() ? "Save and open brief" : "Open brief"}</button>
                    </div>
                </form>
            ) : (
                <>
                    <p className="guided-intake-note" tabIndex={-1} ref={completedHeading}>There are no more suggested questions. Your brief is ready to review.</p>
                    <div className="intake-actions">
                        <button type="button" className="hero-button hero-button-primary" onClick={() => openBrief(answered)}>Open brief</button>
                    </div>
                </>
            )}
            {error && <p className="create-error" role="alert">{error}</p>}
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
            <button type="button" className="example-fill" onClick={onBack}><i className="bi bi-arrow-left" aria-hidden="true" />Back to request</button>
        </section>
    );
}
