import LoadingBook from "./LoadingBook";
import { closePopup, dialogDismissal, expandFrom, showDialogFrom } from "./popupMotion";
import { useEffect, useId, useRef, useState } from "react";
import { createDocx, createPdf } from "./projectFileExports";
import { API_BASE_URL } from "./briefApi";
import { generateProjectDocument } from "./projectDocumentContent";
import { srsPreview } from "./srsExport";
import { mergeClarifications, splitBriefRequest } from "./briefClarifications";
import { useAuth } from "./authContext";
import GuestSignupPrompt from "./GuestSignupPrompt";

const exports = {
    brief: { action: "Export Brief", title: "Project brief", icon: "file-earmark-text" },
    srs: { action: "Export SRS", title: "Software Requirements Specification", icon: "file-earmark-code" },
};

export default function ProjectDocuments({ projectId, brief, originalRequest, answers, summary, shared = false }) {
    const { user } = useAuth();
    const dialog = useRef(null);
    const exportButton = useRef(null);
    const exportOptions = useRef(null);
    const exportOptionsId = useId();
    const running = useRef(null);
    const [type, setType] = useState("brief");
    const [preview, setPreview] = useState(null);
    const [generating, setGenerating] = useState(false);
    const [exporting, setExporting] = useState(false);
    const [error, setError] = useState("");
    const [optionsOpen, setOptionsOpen] = useState(false);
    const option = exports[type];

    useEffect(() => {
        function dismissOutside(event) {
            if (exportOptions.current?.contains(event.target) || exportButton.current?.contains(event.target)) return;
            closePopup(exportOptions.current);
        }

        function dismissOnEscape(event) {
            if (event.defaultPrevented || event.key !== "Escape" || !exportOptions.current?.matches(":popover-open")) return;
            event.preventDefault();
            closePopup(exportOptions.current);
            exportButton.current?.focus({ preventScroll: true });
        }

        document.addEventListener("click", dismissOutside);
        document.addEventListener("keydown", dismissOnEscape);
        return () => {
            running.current?.abort();
            document.removeEventListener("click", dismissOutside);
            document.removeEventListener("keydown", dismissOnEscape);
        };
    }, []);

    async function generate(nextType) {
        running.current?.abort();
        const controller = new AbortController();
        running.current = controller;
        setType(nextType);
        setPreview(null);
        setError("");
        setGenerating(true);
        try {
            if (!projectId) throw new Error("Save the project before exporting a document.");
            const response = await fetch(`${API_BASE_URL}/api/v1/briefs/${encodeURIComponent(projectId)}`, {
                credentials: "include", signal: controller.signal, cache: "no-store",
            });
            const saved = await response.json().catch(() => null);
            if (controller.signal.aborted) return;
            if (!response.ok || !saved) {
                throw new Error(typeof saved?.detail === "string" ? saved.detail : "Could not load the saved brief.");
            }
            if (saved.version !== brief.version) throw new Error("The saved brief changed. Reload Workspace before exporting.");
            const request = splitBriefRequest(saved.original_request);
            const savedDocument = generateProjectDocument(nextType, saved, request.originalRequest,
                mergeClarifications(request.priorAnswers, saved.clarifications ?? []), saved.professional_draft);
            const endpoint = nextType === "srs" ? "srs" : "build-document";
            const generated = await fetch(`${API_BASE_URL}/api/v1/briefs/${encodeURIComponent(projectId)}/${endpoint}`, {
                method: "POST", credentials: "include", signal: controller.signal,
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ version: saved.version }),
            });
            const document = await generated.json().catch(() => null);
            if (controller.signal.aborted) return;
            if (!generated.ok || !document) {
                throw new Error(typeof document?.detail === "string" ? document.detail : "Document generation failed. Try again.");
            }
            const aiSections = nextType === "srs" ? srsPreview(document, saved).sections : [
                ["Executive summary", document.overview],
                ["Project goal", [document.problem, document.goal, document.success]],
                ["Scope overview", document.features.map((row) => row.join(" — "))],
                ["Exclusions and deferred work", [document.excluded, document.later]],
                ["Proposed delivery phases", document.phases.map((row) => row.join(" — "))],
                ["Responsibilities", document.responsibilities.map((row) => row.join(" — "))],
                ["Risks and assumptions", document.risks.map((row) => row.join(" — "))],
                ["Proposed commercial terms and communication", [...document.costs, ...document.contact]],
                ["Next steps and sign-off", document.actions],
            ];
            const sections = [...aiSections, ...savedDocument.sections];
            const content = [`# ${savedDocument.title}`, ...sections.map(([heading, body]) =>
                `## ${heading}\n\n${Array.isArray(body) ? body.map((line) => "- " + line).join("\n") : body}`,
            )].join("\n\n");
            setPreview({ ...savedDocument, sections, content });
        } catch (failure) {
            if (!controller.signal.aborted) setError(failure instanceof TypeError
                ? "Could not reach document generation. Check the connection and try again."
                : failure.message);
        } finally {
            if (running.current === controller) {
                running.current = null;
                setGenerating(false);
            }
        }
    }

    function openExport(event, nextType) {
        const origin = event.currentTarget.getBoundingClientRect();
        exportOptions.current?.hidePopover();
        showDialogFrom(dialog.current, exportButton.current, origin);
        if (shared) {
            setType(nextType);
            setError("");
            setPreview(generateProjectDocument(nextType, brief, originalRequest, answers, summary));
            return;
        }
        void generate(nextType);
    }

    async function download(format) {
        setExporting(true);
        setError("");
        try {
            const file = format === "pdf" ? await createPdf(preview)
                : format === "docx" ? await createDocx(preview)
                : new Blob([preview.content], { type: "text/markdown;charset=utf-8" });
            const url = URL.createObjectURL(file);
            const link = document.createElement("a");
            link.href = url;
            link.download = `${preview.filename}.${format}`;
            document.body.append(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 30000);
        } catch {
            setError("The file could not be created. Try downloading it again.");
        } finally {
            setExporting(false);
        }
    }

    if (user?.is_guest) return <GuestSignupPrompt title="Sign in to export"
        autoOpen={false} triggerLabel="Sign in to export PDF" triggerClassName="button button-primary" returnTo="/projects"
        triggerContent={<><i className="bi bi-box-arrow-up" aria-hidden="true" />
            <span>Sign in to export PDF</span></>}>
        Sign in to export and share your brief as a PDF.
    </GuestSignupPrompt>;

    return (
        <>
            <button ref={exportButton} type="button" className="button button-primary project-export-button"
                aria-controls={exportOptionsId} aria-expanded={optionsOpen} aria-label="Export" title="Export" disabled={exporting}
                onClick={(event) => {
                    const popup = exportOptions.current;
                    if (popup.matches(":popover-open")) closePopup(popup);
                    else {
                        popup.showPopover({ source: event.currentTarget });
                        popup.querySelector("button")?.focus({ preventScroll: true });
                    }
                }}>
                <i className="bi bi-box-arrow-up" aria-hidden="true" />
                <span className="expand-button-label" aria-hidden="true">Export</span>
            </button>
            <div ref={exportOptions} id={exportOptionsId} className="project-export-options" popover="manual"
                role="group" aria-label="Export a document"
                onToggle={(event) => {
                    const isOpen = event.currentTarget.matches(":popover-open");
                    setOptionsOpen(isOpen);
                    if (isOpen) expandFrom(event.currentTarget, exportButton.current);
                }}>
                {Object.entries(exports).map(([key, { action, icon }]) => (
                    <button key={key} type="button" onClick={(event) => openExport(event, key)}>
                        <i className={`bi bi-${icon}`} aria-hidden="true" />{action}
                    </button>
                ))}
            </div>
            <dialog ref={dialog} className="project-document-dialog" aria-labelledby="project-document-title"
                onClose={() => { if (!dialog.current?.open) running.current?.abort(); }} {...dialogDismissal()}>
                <header className="card-heading">
                    <h2 id="project-document-title">{shared ? preview?.label || "Shared project brief" : option.title}</h2>
                    <button type="button" className="icon-button" onClick={() => closePopup(dialog.current)}
                        aria-label="Close document preview"><i className="bi bi-x-lg" aria-hidden="true" /></button>
                </header>
                {generating && <LoadingBook>Generating your document from the saved brief…</LoadingBook>}
                {error && <p className="project-download-status" role="alert">{error}</p>}
                {!preview && error && <button type="button" className="button button-secondary"
                    onClick={() => generate(type)}>Retry</button>}
                {preview && (
                    <>
                        <pre>{preview.content}</pre>
                        <div className="brief-actions">
                            <button type="button" className="button button-primary" disabled={exporting}
                                onClick={() => download("pdf")}>Download PDF</button>
                            {type === "srs" && <>
                                <button type="button" className="button button-secondary" disabled={exporting}
                                    onClick={() => download("docx")}>Download Word (.docx)</button>
                                <button type="button" className="button button-secondary" disabled={exporting}
                                    onClick={() => download("md")}>Download Markdown</button>
                            </>}
                        </div>
                        {exporting && <LoadingBook inline className="project-download-status">Creating file…</LoadingBook>}
                    </>
                )}
            </dialog>
        </>
    );
}
