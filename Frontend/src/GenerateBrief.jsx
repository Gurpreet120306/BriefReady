import { saveBriefRevision } from "./briefRevision";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import GuidedIntake from "./GuidedIntake";
import SiteNav from "./SiteNav";
import { MAX_REQUEST_LENGTH, requestGeneratedBrief } from "./briefApi";
import { shuffleExamples } from "./exampleBriefs";
import { formatBriefRequest } from "./briefClarifications";
import { INTAKE_QUESTION_LIMIT, technicalExperience } from "./intakePreferences";
import "./Site.css";

const MAX_ATTACHMENTS = 6;
const MAX_FILE_SIZE = 8 * 1024 * 1024;

export default function GenerateBrief() {
    const navigate = useNavigate();
    const [projectRequest, setProjectRequest] = useState("");
    const [technicalLevel, setTechnicalLevel] = useState("");
    const [examples] = useState(shuffleExamples);
    const [exampleIndex, setExampleIndex] = useState(-1);
    const [guide, setGuide] = useState(null);
    const [pending, setPending] = useState(false);
    const [generationStatus, setGenerationStatus] = useState("");
    const [error, setError] = useState("");
    const [attachments, setAttachments] = useState([]);
    const [attachmentError, setAttachmentError] = useState("");
    const previewUrls = useRef(new Set());
    const attachmentInputRef = useRef(null);
    const nextAttachmentId = useRef(0);
    const generationRequest = useRef(null);
    const requestField = useRef(null);

    useEffect(() => {
        const urls = previewUrls.current;
        return () => {
            urls.forEach((url) => URL.revokeObjectURL(url));
            urls.clear();
            generationRequest.current?.abort();
        };
    }, []);

    function useExample() {
        const next = (exampleIndex + 1) % examples.length;
        setExampleIndex(next);
        setProjectRequest(examples[next].original_request);
        setError("");
    }

    function addAttachments(event) {
        const selected = Array.from(event.target.files);
        event.target.value = "";
        if (!selected.length) return;

        const available = MAX_ATTACHMENTS - attachments.length;
        const accepted = [];
        const rejected = [];
        for (const file of selected) {
            if (file.size > MAX_FILE_SIZE) {
                rejected.push(`${file.name} is larger than 8 MB.`);
                continue;
            }
            if (accepted.length === available) {
                rejected.push(`You can attach up to ${MAX_ATTACHMENTS} files.`);
                break;
            }
            const isImage = file.type.startsWith("image/");
            const previewUrl = isImage ? URL.createObjectURL(file) : "";
            if (previewUrl) previewUrls.current.add(previewUrl);
            const includeText = !isImage && (
                file.type.startsWith("text/") || /\.(txt|md|csv|tsv|json)$/i.test(file.name)
            );
            accepted.push({ id: nextAttachmentId.current++, file, previewUrl, includeText });
        }
        setAttachments((current) => [...current, ...accepted]);
        setAttachmentError(rejected.join(" "));
    }

    function removeAttachment(attachment) {
        if (attachment.previewUrl) {
            URL.revokeObjectURL(attachment.previewUrl);
            previewUrls.current.delete(attachment.previewUrl);
        }
        setAttachments((current) => current.filter(({ id }) => id !== attachment.id));
        setAttachmentError("");
    }

    function openBrief(brief) {
        navigate(`/dashboard?id=${encodeURIComponent(brief.id)}`, { state: { brief } });
    }

    function cancelGeneration(event) {
        event.preventDefault();
        const controller = generationRequest.current;
        if (!controller) return;
        generationRequest.current = null;
        controller.abort();
        setPending(false);
        setGenerationStatus("Generation canceled. Your request is still here.");
    }

    async function startBrief(event) {
        event.preventDefault();
        if (generationRequest.current || !technicalLevel) return;
        const direct = event.nativeEvent.submitter?.value === "direct";
        const request = projectRequest.trim();
        if (request.length < 5 || request.length > MAX_REQUEST_LENGTH) {
            setError("Enter a project request between 5 and 20,000 characters.");
            return;
        }
        const controller = new AbortController();
        generationRequest.current = controller;
        setPending(true);
        setGenerationStatus("");
        setError("");
        try {
            const references = [];
            for (const { file } of attachments.filter(({ includeText }) => includeText)) {
                const text = await file.text().then((value) => value.trim()).catch(() => {
                    throw new Error(`Could not read ${file.name}. Remove it and try again.`);
                });
                if (controller.signal.aborted) return;
                if (text) references.push(`Reference file: ${file.name}\n${text}`);
            }
            const fullRequest = [request, ...references].join("\n\n");
            const preparedRequest = formatBriefRequest(fullRequest, [], technicalLevel);
            if (preparedRequest.length > MAX_REQUEST_LENGTH) {
                setError("The request and text attachments exceed 20,000 characters. Shorten the request or remove a text attachment.");
                return;
            }

            if (controller.signal.aborted) return;
            const brief = await requestGeneratedBrief(preparedRequest, controller.signal);
            if (controller.signal.aborted) return;
            if (direct) openBrief(brief);
            else setGuide({ request: fullRequest, brief });
        } catch (err) {
            if (!controller.signal.aborted) setError(err.message);
        } finally {
            if (!controller.signal.aborted && generationRequest.current === controller) {
                generationRequest.current = null;
                setPending(false);
            }
        }
    }

    return (
        <div className="site-page create-page">
            <SiteNav />
            <main className="create-main">
                <header className="create-heading">
                    <div className="page-width">
                        <h1>Generate a brief</h1>
                        <p>Describe your project and let AI ask follow-up questions, or generate a brief directly.</p>
                    </div>
                </header>
                <div className="create-layout page-width">
                    <section className="request-form-card">
                        {guide ? (
                            <GuidedIntake
                                initialBrief={guide.brief}
                                projectRequest={guide.request}
                                technicalLevel={technicalLevel}
                                onOpenBrief={(brief, responses) => {
                                    if (responses.length) {
                                        const answers = responses.map(({ question, answer }) => `${question}\n${answer}`).join("\n\n");
                                        saveBriefRevision(brief.id, {
                                            request: formatBriefRequest(guide.request, responses, technicalLevel),
                                            answersText: `Clarifications\n\n${answers}`,
                                        });
                                    }
                                    openBrief(brief);
                                }}
                                onBack={() => {
                                    setGuide(null);
                                    requestAnimationFrame(() => requestField.current?.focus());
                                }}
                            />
                        ) : <form onSubmit={startBrief} aria-busy={pending}>
                            <fieldset className="intake-experience" aria-describedby="intake-experience-hint" disabled={pending}>
                                <legend>How technical should the questions be?</legend>
                                <p className="request-hint" id="intake-experience-hint">Choose what you’re comfortable answering. Guided intake asks up to {INTAKE_QUESTION_LIMIT} questions.</p>
                                <div className="intake-experience-options">
                                    {Object.entries(technicalExperience).map(([level, { label, description }]) => (
                                        <label key={level}>
                                            <input type="radio" name="technical-level" value={level} required
                                                checked={technicalLevel === level} onChange={() => setTechnicalLevel(level)} />
                                            <span><strong>{label}</strong><small>{description}</small></span>
                                        </label>
                                    ))}
                                </div>
                            </fieldset>
                            <label htmlFor="project-request">Project request</label>
                            <p className="request-hint" id="project-request-hint">Include the goal, what needs to be delivered, and any constraints you know.</p>
                            <div className="project-request-composer">
                                <textarea ref={requestField} id="project-request" name="project_request" aria-describedby="project-request-hint" value={projectRequest} onChange={(event) => setProjectRequest(event.target.value)} placeholder="Paste or write the request here." rows={8} minLength={5} maxLength={MAX_REQUEST_LENGTH} required disabled={pending} />
                                <input ref={attachmentInputRef} type="file" multiple hidden onChange={addAttachments} disabled={pending} />
                                <div className="composer-toolbar">
                                    <button type="button" className="composer-attach" onClick={() => attachmentInputRef.current?.click()} aria-describedby="attachment-note" disabled={pending}>
                                        <i className="bi bi-paperclip" aria-hidden="true" />
                                        Add images or files
                                    </button>
                                </div>
                                {attachments.length > 0 && (
                                    <ul className="brief-attachments" aria-label="Attached files">
                                        {attachments.map((attachment) => (
                                            <li className="brief-attachment" key={attachment.id}>
                                                {attachment.previewUrl
                                                    ? <img src={attachment.previewUrl} alt="" />
                                                    : <i className="bi bi-file-earmark" aria-hidden="true" />}
                                                <span className="brief-attachment-name" title={attachment.file.name}>
                                                    {attachment.file.name}
                                                    <small>{attachment.includeText ? "Used for generation" : "Local reference"}</small>
                                                </span>
                                                <button type="button" onClick={() => removeAttachment(attachment)} aria-label={`Remove ${attachment.file.name}`} disabled={pending}>
                                                    <i className="bi bi-x-lg" aria-hidden="true" />
                                                </button>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </div>
                            <div className="textarea-foot"><button type="button" className="example-fill" onClick={useExample} disabled={pending}><i className="bi bi-magic" aria-hidden="true" />{exampleIndex < 0 ? "Use an example" : "Use another example"}</button><span>{projectRequest.length.toLocaleString()} / {MAX_REQUEST_LENGTH.toLocaleString()}</span></div>
                            <p className="attachment-note" id="attachment-note">Up to six files, 8 MB each. Generation uses the request and plain-text attachments. Images and other files are local references.</p>
                            {attachmentError && <div className="create-error" role="alert"><i className="bi bi-exclamation-circle" aria-hidden="true" />{attachmentError}</div>}
                            {error && <div className="create-error" role="alert"><i className="bi bi-exclamation-circle" aria-hidden="true" />{error}</div>}
                            <div className="form-submit-row intake-start-actions">
                                <span><i className="bi bi-lock" aria-hidden="true" /> Remove sensitive details before submitting.</span>
                                <div className="intake-actions">
                                    {pending ? (
                                        <button type="button" className="hero-button hero-button-outline" onClick={cancelGeneration}>
                                            <i className="bi bi-x-lg" aria-hidden="true" />Cancel generation
                                        </button>
                                    ) : (
                                        <>
                                            <button type="submit" value="guided" className="hero-button hero-button-primary">
                                                <i className="bi bi-stars" aria-hidden="true" />Start guided brief
                                            </button>
                                            <button type="submit" value="direct" className="hero-button hero-button-outline">Generate directly</button>
                                        </>
                                    )}
                                </div>
                            </div>
                            {pending && <p className="intake-progress" role="status"><span className="button-spinner" aria-hidden="true" />Preparing your brief…</p>}
                            {generationStatus && <p className="intake-progress" role="status">{generationStatus}</p>}
                        </form>}
                    </section>

                    <aside className="create-side">
                        <section className="paper-note note-unclear side-process" aria-labelledby="intake-next">
                            <h2 id="intake-next">What happens next</h2>
                            <ol>
                                <li><strong>Read the requirements</strong><span>See what the request already confirms.</span></li>
                                <li><strong>Review open decisions</strong><span>Use the suggested questions to fill in gaps.</span></li>
                                <li><strong>Confirm what to deliver</strong><span>Edit the brief before you share it.</span></li>
                            </ol>
                        </section>
                    </aside>
                </div>
            </main>
            <footer className="create-footer page-width"><span>© 2026 BriefReady</span></footer>
        </div>
    );
}
