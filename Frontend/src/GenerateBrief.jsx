import LoadingBook from "./LoadingBook";
import DeleteButton from "./DeleteButton";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import AnimatedBook from "./AnimatedBook";
import DailyCrossword from "./DailyCrossword";
import GuidedIntake from "./GuidedIntake";
import GuestSignupPrompt from "./GuestSignupPrompt";
import { useAuth } from "./authContext";
import { MAX_REQUEST_LENGTH, prepareWorkspaceBrief, requestGeneratedBrief, saveBriefClarifications } from "./briefApi";
import { shuffleExamples } from "./exampleBriefs";
import { formatBriefRequest } from "./briefClarifications";
import TechnicalityPicker from "./TechnicalityPicker";
import ProjectPicker from "./ProjectPicker";
import "./Site.css";
import "./NewBrief.css";

const MAX_ATTACHMENTS = 6;
const MAX_FILE_SIZE = 8 * 1024 * 1024;

export default function GenerateBrief() {
    const navigate = useNavigate();
    const { user } = useAuth();
    const guestId = user?.is_guest ? user.id : null;
    const [crosswordOrigin, setCrosswordOrigin] = useState(null);
    const [projectRequest, setProjectRequest] = useState("");
    const [selectedTechnicalLevel, setSelectedTechnicalLevel] = useState("");
    const technicalLevel = selectedTechnicalLevel || "nontechnical";
    const [examples] = useState(shuffleExamples);
    const [exampleIndex, setExampleIndex] = useState(-1);
    const [guide, setGuide] = useState(null);
    const [pending, setPending] = useState(false);
    const [generationStatus, setGenerationStatus] = useState("");
    const [error, setError] = useState("");
    const [attachments, setAttachments] = useState([]);
    const [attachmentError, setAttachmentError] = useState("");
    const [composerHovered, setComposerHovered] = useState(false);
    const [composerFocused, setComposerFocused] = useState(false);
    const previewUrls = useRef(new Set());
    const attachmentInputRef = useRef(null);
    const nextAttachmentId = useRef(0);
    const generationRequest = useRef(null);
    const requestField = useRef(null);
    const book = useRef(null);

    useEffect(() => {
        const urls = previewUrls.current;
        return () => {
            urls.forEach((url) => URL.revokeObjectURL(url));
            urls.clear();
            generationRequest.current?.abort();
        };
    }, []);

    function fillExample(next = (exampleIndex + 1) % examples.length) {
        setExampleIndex(next);
        setProjectRequest(examples[next].original_request);
        setError("");
        requestField.current?.focus();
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
        prepareWorkspaceBrief(user?.id, brief.id, brief);
        navigate(`/dashboard?id=${encodeURIComponent(brief.id)}`);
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
        const direct = Boolean(guestId) || event.nativeEvent.submitter?.value === "direct";
        const request = projectRequest.trim();
        if (request.length < 5 || request.length > MAX_REQUEST_LENGTH) {
            setError("Enter a project request between 5 and 20,000 characters.");
            return;
        }
        const controller = new AbortController();
        generationRequest.current = controller;
        book.current?.clearTurns();
        setComposerFocused(false);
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
            const brief = await requestGeneratedBrief(preparedRequest, controller.signal, direct ? "direct" : "guided");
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
        <div className={`create-page${guide ? "" : " new-brief-page"}`}>
            {guide ? <div className="create-main">
                <header className="create-heading">
                    <div className="page-width">
                        <h1>Generate a brief</h1>
                    </div>
                </header>
                <div className="create-layout page-width">
                    <section className="request-form-card">
                        <GuidedIntake
                            initialBrief={guide.brief}
                            projectRequest={guide.request}
                            technicalLevel={technicalLevel}
                            onSaveAnswers={saveBriefClarifications}
                            onOpenBrief={openBrief}
                            onBack={() => {
                                setGuide(null);
                                requestAnimationFrame(() => requestField.current?.focus());
                            }}
                        />
                    </section>
                </div>
            </div> : <div className="new-brief-main">
                <header className="new-brief-heading">
                    <AnimatedBook ref={book} composerActive={composerHovered || composerFocused} locked={pending} onUnlock={setCrosswordOrigin} />
                    <h1>What are we building today?</h1>
                    <p className="new-brief-intro">Turn your idea into a clear project brief.</p>
                </header>
                <form className="new-brief-form" onSubmit={startBrief} aria-busy={pending}>
                    <div className="project-request-composer new-brief-composer"
                        onPointerEnter={(event) => { if (event.pointerType === "mouse") setComposerHovered(true); }}
                        onPointerLeave={() => setComposerHovered(false)}
                        onFocus={() => setComposerFocused(true)}
                        onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setComposerFocused(false); }}>
                        <div className="new-brief-detail">
                            <TechnicalityPicker value={selectedTechnicalLevel} onChange={setSelectedTechnicalLevel} disabled={pending} />
                        </div>
                        <label className="visually-hidden" htmlFor="project-request">Project request</label>
                        <textarea ref={requestField} id="project-request" name="project_request" value={projectRequest}
                            onChange={(event) => setProjectRequest(event.target.value)} placeholder="Describe your project, goal, or idea…"
                            rows={2} minLength={5} maxLength={MAX_REQUEST_LENGTH} required disabled={pending} />
                        <div className="new-brief-toolbar">
                            <div className="new-brief-tools">
                                <input ref={attachmentInputRef} type="file" multiple hidden onChange={addAttachments} disabled={pending} />
                                <button type="button" className="button new-brief-icon-action new-brief-attach" aria-label="Attach files"
                                    onPointerEnter={(event) => { if (event.pointerType === "mouse") book.current?.turnPages("right"); }}
                                    onClick={() => {
                                        book.current?.turnPages("right");
                                        attachmentInputRef.current?.click();
                                    }}
                                    aria-describedby="attachment-note" disabled={pending}>
                                    <i className="bi bi-paperclip" aria-hidden="true" />
                                    <span className="expand-button-label" aria-hidden="true">Attach files</span>
                                </button>
                                <div className="new-brief-example-tools">
                                    <button type="button" className="new-brief-tool"
                                        onPointerEnter={(event) => { if (event.pointerType === "mouse") book.current?.turnPages("left"); }}
                                        onClick={() => {
                                            book.current?.turnPages("left");
                                            fillExample();
                                        }} disabled={pending}>
                                        <i className="bi bi-stars" aria-hidden="true" />
                                        {exampleIndex < 0 ? "Use an example" : "Another example"}
                                    </button>
                                    <div className="new-brief-example-picker">
                                        <ProjectPicker compact label="Choose an example" icon={null} triggerText="" disabled={pending}
                                            options={examples} value={examples[exampleIndex]?.slug}
                                            onChange={(slug) => {
                                                book.current?.turnPages("left");
                                                fillExample(examples.findIndex((example) => example.slug === slug));
                                            }} />
                                    </div>
                                </div>
                            </div>
                            <div className="new-brief-paths">
                                {pending ? <button type="button" className="button button-secondary" onClick={cancelGeneration}>Cancel generation</button>
                                    : <>
                                        {guestId ? <GuestSignupPrompt title="Unlock guided briefs"
                                            triggerLabel="Guided brief · Sign in" autoOpen={false} returnTo="/dashboard?new=brief">
                                            Sign in to use guided briefs. You can still create briefs with Generate now.
                                        </GuestSignupPrompt> : <>
                                            <button type="submit" value="guided" className="button button-primary" aria-describedby="guided-path-help">Start guided brief</button>
                                            <span id="guided-path-help" className="visually-hidden">Answer follow-up questions before reviewing the brief.</span>
                                        </>}
                                        <button type="submit" value="direct" className="button button-secondary" aria-describedby="direct-path-help">Generate now</button>
                                        <span id="direct-path-help" className="visually-hidden">Create a brief from your request as written.</span>
                                    </>}
                            </div>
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
                                        <DeleteButton onClick={() => removeAttachment(attachment)}
                                            label={`Remove ${attachment.file.name}`} disabled={pending} />
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                    <div className="new-brief-helper">
                        <p id="attachment-note">Up to six files, 8 MB each. Only plain-text files are included in generation.</p>
                        <span>{projectRequest.length.toLocaleString()} / {MAX_REQUEST_LENGTH.toLocaleString()}</span>
                    </div>
                    {attachmentError && <div className="create-error" role="alert"><i className="bi bi-exclamation-circle" aria-hidden="true" />{attachmentError}</div>}
                    {error && <div className="create-error" role="alert"><i className="bi bi-exclamation-circle" aria-hidden="true" />{error}</div>}
                    {pending && <LoadingBook inline className="intake-progress">Preparing your brief…</LoadingBook>}
                    {generationStatus && <p className="intake-progress" role="status">{generationStatus}</p>}
                    <p className="new-brief-footnote">Remove sensitive details before submitting.</p>
                </form>
            </div>}
            {crosswordOrigin && <DailyCrossword origin={crosswordOrigin} onClose={() => setCrosswordOrigin(null)} />}
        </div>
    );
}
