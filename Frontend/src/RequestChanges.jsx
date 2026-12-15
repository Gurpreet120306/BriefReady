import { useEffect, useRef, useState } from "react";
import { MAX_REQUEST_LENGTH } from "./briefApi";
import { formatBriefRequest } from "./briefClarifications";

export default function RequestChanges({ originalRequest, priorAnswers, technicalLevel, selected, onToggleSuggestion, onClearSuggestions, onApply, pending, setPending, disabled }) {
    const fileInput = useRef(null);
    const textInput = useRef(null);
    const inFlight = useRef(null);
    const [changes, setChanges] = useState("");
    const [attachment, setAttachment] = useState(null);
    const [error, setError] = useState("");
    const edit = selected.find(({ action }) => action === "Edit");
    const busy = disabled || pending;
    const hasChanges = Boolean(selected.length || changes.trim() || attachment);

    useEffect(() => () => inFlight.current?.abort(), []);

    function attachFile(event) {
        const file = event.target.files[0];
        event.target.value = "";
        if (!file) return;
        if (!/\.(txt|md|csv|json)$/i.test(file.name) || file.size > 8 * 1024 * 1024) {
            setError("Choose a TXT, Markdown, CSV, or JSON file up to 8 MB.");
            return;
        }
        setError("");
        setAttachment(file);
    }

    function reset() {
        onClearSuggestions();
        setChanges("");
        setAttachment(null);
        setError("");
    }

    async function applyChanges(event) {
        event.preventDefault();
        if (busy || inFlight.current || !hasChanges) return;

        const controller = new AbortController();
        inFlight.current = controller;
        setPending(true);
        setError("");

        try {
            const fileText = attachment ? await attachment.text() : "";
            if (controller.signal.aborted) return;

            const wording = changes.trim();
            if (edit && !wording) throw new Error("Enter the new wording in the change box.");
            const reference = fileText.trim() ? `Reference file (${attachment.name}):\n${fileText}` : "";
            const notes = [edit ? "" : wording, reference].filter(Boolean).join("\n\n");
            const revision = [
                selected.length ? `Selected improvements:\n${selected.map(({ action, title }) => `• ${action}: ${title}`).join("\n")}` : "",
                edit ? `New wording for ${edit.title}\n${wording}` : "",
                notes,
            ].filter(Boolean).join("\n\n");
            if (!revision) throw new Error("The attachment is empty. Enter a change or choose another file.");

            const revisionLabel = "Requested brief changes";
            const contextLabel = "Current project brief";
            const earlierChanges = priorAnswers.find(({ question }) => question === revisionLabel)?.answer;
            const answers = priorAnswers.filter(({ question }) => question !== revisionLabel && question !== contextLabel);
            const projectRequest = formatBriefRequest(originalRequest, [
                ...answers,
                { question: revisionLabel, answer: [earlierChanges, revision].filter(Boolean).join("\n\n") },
            ], technicalLevel);
            if (projectRequest.length > MAX_REQUEST_LENGTH) {
                throw new Error("The brief and changes exceed 20,000 characters. Shorten the changes or remove the attachment.");
            }

            // Yield for the pending button to render before committing the local revision.
            await new Promise((resolve) => window.setTimeout(resolve, 250));
            if (controller.signal.aborted) return;
            const selections = selected.map((item) => item === edit ? { ...item, replacement: wording } : item);
            onApply({ request: projectRequest, selections, notes });
            reset();
        } catch (failure) {
            if (!controller.signal.aborted) setError(failure.message);
        } finally {
            inFlight.current = null;
            if (!controller.signal.aborted) setPending(false);
        }
    }

    return (
        <form className="request-changes" aria-label="Change the project brief" onSubmit={applyChanges}>
            <div className="request-composer">
                {selected.length > 0 && (
                    <div className="request-chips" role="group" aria-label="Selected improvements">
                        {selected.map(({ action, title, label = title }) => (
                            <button key={title} type="button" aria-label={`Deselect ${action.toLowerCase()} suggestion for ${label}`}
                                disabled={busy} onClick={() => {
                                    onToggleSuggestion(action, title);
                                    textInput.current?.focus({ preventScroll: true });
                                }}>
                                <span>{action === "Add" ? title : `${action} ${label}`}</span><i className="bi bi-x-lg" aria-hidden="true" />
                            </button>
                        ))}
                    </div>
                )}
                <textarea
                    ref={textInput}
                    value={changes}
                    onChange={(event) => { setChanges(event.target.value); setError(""); }}
                    disabled={busy}
                    rows={2}
                    maxLength={MAX_REQUEST_LENGTH}
                    aria-label="Describe changes to the brief"
                    placeholder={edit ? "Type the new wording for the selected suggestion…" : "Describe changes to the brief…"}
                />
                <div className="request-composer-toolbar">
                    <div className="request-composer-attachment">
                        <input ref={fileInput} type="file" accept=".txt,.md,.csv,.json" hidden onChange={attachFile} />
                        <button type="button" className="icon-button" aria-label="Attach a text reference" title="Attach a text reference" disabled={busy} onClick={() => fileInput.current?.click()}>
                            <i className="bi bi-paperclip" aria-hidden="true" />
                        </button>
                        {attachment && (
                            <button type="button" className="icon-button" aria-label={`Remove attachment ${attachment.name}`} title="Remove attachment" disabled={busy} onClick={() => {
                                setAttachment(null);
                                textInput.current?.focus({ preventScroll: true });
                            }}>
                                <i className="bi bi-x-lg" aria-hidden="true" />
                            </button>
                        )}
                        {attachment && <p className="request-attachment-name" role="status" title={attachment.name}>{attachment.name}</p>}
                    </div>
                    <div className="request-composer-actions">
                        <button type="button" className="request-composer-reset" disabled={busy || !(selected.length || changes || attachment || error)} onClick={() => {
                            reset();
                            textInput.current?.focus({ preventScroll: true });
                        }}>Reset</button>
                        <button
                            type="submit"
                            className="button button-primary request-composer-submit"
                            aria-label={pending ? "Applying changes" : "Apply changes"}
                            title={pending ? undefined : "Apply changes"}
                            aria-busy={pending}
                            disabled={busy || !hasChanges}
                        >
                            <i className={`bi ${pending ? "bi-hourglass-split" : "bi-arrow-right"}`} aria-hidden="true" />
                            <span className="expand-button-label" aria-hidden="true">{pending ? "Applying changes…" : "Apply changes"}</span>
                        </button>
                    </div>
                </div>
                <span className="visually-hidden" role="status">{pending ? "Applying changes…" : ""}</span>
            </div>
            {error && <p className="questions-error" role="alert">{error}</p>}
        </form>
    );
}
