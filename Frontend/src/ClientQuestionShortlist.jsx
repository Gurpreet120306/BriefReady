import { useState } from "react";
import { formatClientQuestions } from "./clientQuestions";

export default function ClientQuestionShortlist({ questions }) {
    const [status, setStatus] = useState("");
    const [showText, setShowText] = useState(false);
    const shortlist = questions.slice(0, 5);
    const text = formatClientQuestions(shortlist);

    async function copyQuestions() {
        try {
            await navigator.clipboard.writeText(text);
            setStatus("Client questions copied.");
        } catch {
            setShowText(true);
            setStatus("Select and copy the questions below.");
        }
    }

    return <section className="client-question-shortlist">
        <h3>Priority client questions</h3>
        {shortlist.length ? <>
            <ol>{shortlist.map(({ question }) => <li key={question}>{question}</li>)}</ol>
            <button className="button button-secondary" type="button" onClick={copyQuestions}>Copy client questions</button>
            {showText && <textarea aria-label="Questions to copy" readOnly value={text} onFocus={(event) => event.target.select()} />}
            {status && <p role="status">{status}</p>}
        </> : <p>No unanswered client questions.</p>}
    </section>;
}
