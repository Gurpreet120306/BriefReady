import { useEffect, useRef, useState } from "react";
import { MAX_REQUEST_LENGTH } from "./briefApi";

export default function RequestChanges({ selected, onToggleSuggestion, onClearSuggestions, onApply, pending, setPending, disabled }) {
    const fileInput = useRef(null);
    const textInput = useRef(null);
    const inFlight = useRef(null);
    const [changes, setChanges] = useState("");
    const [attachment, setAttachment] = useState(null);
    const [feedback, setFeedback] = useState(null);
    const edit = selected.find(({ action }) => action === "Edit");
    const applyingSuggestions = selected.length > 0;
    const error = feedback && (feedback.suggestions === undefined || feedback.suggestions === applyingSuggestions)
        ? feedback.message : "";
    const submitLabel = "Revise brief";
    const pendingLabel = "Revising brief…";
    const busy = disabled || pending;
    const hasChanges = edit ? Boolean(changes.trim()) : Boolean(applyingSuggestions || changes.trim() || attachment);

    useEffect(() => () => inFlight.current?.abort(), []);

    useEffect(() => {
        if (!feedback) return undefined;
        const timeout = window.setTimeout(() => setFeedback(null), 5000);
        return () => window.clearTimeout(timeout);
    }, [feedback]);

    function attachFile(event) {
        const file = event.target.files[0];
        event.target.value = "";
        if (!file) return;
        if (!/\.(txt|md|csv|json)$/i.test(file.name) || file.size > 8 * 1024 * 1024) {
            setFeedback({ message: "Choose a TXT, Markdown, CSV, or JSON file up to 8 MB." });
            return;
        }
        setFeedback(null);
        setAttachment(file);
    }

    function reset() {
        onClearSuggestions();
        setChanges("");
        setAttachment(null);
        setFeedback(null);
    }

    async function applyChanges(event) {
        event.preventDefault();
        if (busy || inFlight.current || !hasChanges) return;

        const controller = new AbortController();
        inFlight.current = controller;
        setPending(true);
        setFeedback(null);

        try {
            const wording = changes.trim();
            const fileText = attachment ? await attachment.text() : "";
            if (controller.signal.aborted) return;

            const reference = fileText.trim() ? `Reference file (${attachment.name}):\n${fileText}` : "";
            const notes = [edit ? "" : wording, reference].filter(Boolean).join("\n\n");
            if (!selected.length && !notes) throw new Error("The attachment is empty. Enter a change or choose another file.");
            if (notes.length > MAX_REQUEST_LENGTH) throw new Error("Keep change instructions and attached text under 20,000 characters.");

            const selections = selected.map(item => item === edit ? { ...item, replacement: wording } : item);
            await onApply({ selections, notes });
            if (!controller.signal.aborted) reset();
        } catch (failure) {
            if (!controller.signal.aborted) setFeedback({
                message: failure.message || "Could not save the change. Please retry.",
                suggestions: applyingSuggestions,
            });
        } finally {
            inFlight.current = null;
            if (!controller.signal.aborted) setPending(false);
        }
    }

    return (
        <form className="request-changes" aria-label="Change the project brief" onSubmit={applyChanges}>
            {error && <p className="request-change-feedback" role="alert"><i className="bi bi-exclamation-circle" aria-hidden="true" />{error}</p>}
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
                    onChange={(event) => setChanges(event.target.value)}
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
                            aria-label={pending ? pendingLabel : submitLabel}
                            title={pending ? undefined : submitLabel}
                            aria-busy={pending}
                            disabled={busy || !hasChanges}
                        >
                            <i className={`bi ${pending ? "bi-hourglass-split" : "bi-arrow-right"}`} aria-hidden="true" />
                            <span className="expand-button-label" aria-hidden="true">{pending ? pendingLabel : submitLabel}</span>
                        </button>
                    </div>
                </div>
                <span className="visually-hidden" role="status">{pending ? pendingLabel : ""}</span>
            </div>
        </form>
    );
}
