import { useRef, useState } from "react";
import { createDocx, createPdf } from "./projectFileExports";

function items(values) {
    return values.length ? values.map((value) => "- " + value).join("\n") : "- None recorded.";
}

function openDecisions(brief) {
    return [
        ...(brief.unclear_wording || []).map(({ quote, reason }) => `“${quote}” — ${reason}`),
        ...(brief.missing_decisions || []).map(({ topic, description }) => `${topic}: ${description}`),
    ];
}

function clarificationText(answers) {
    return answers.map(({ question, answer }) => `${question} — ${answer}`);
}

function generateProjectDocument(type, brief, originalRequest, answers, summary) {
    const deliverables = brief.deliverables || [];
    const confirmed = [...new Set([
        ...(brief.confirmed_requirements || []).map(({ requirement }) => requirement),
        ...deliverables.filter(({ status }) => status === "confirmed").map(({ title }) => title),
    ].filter(Boolean))];
    const suggested = deliverables.filter(({ status }) => status !== "confirmed").map(({ title }) => title);
    const decisions = openDecisions(brief);

    const sections = type === "srs" ? [
        ["Purpose and scope", originalRequest || "No original request was saved."],
        ["Confirmed requirements", confirmed.map((requirement, index) => `REQ-${String(index + 1).padStart(2, "0")}: ${requirement}`)],
        ["Proposed scope", suggested],
        ["Answered clarifications", clarificationText(answers)],
        ["Open decisions", decisions],
    ] : [
        ["Project summary", summary || originalRequest || "No project summary was saved."],
        ["Confirmed scope", confirmed],
        ["Suggested deliverables", suggested],
        ["Answered clarifications", clarificationText(answers)],
        ["Open decisions", decisions],
    ];
    const label = type === "srs" ? "Software Requirements Specification" : "Project brief";
    const slug = (brief.title || "project").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "project";
    const title = brief.title || "Project";
    const content = [`# ${title}`, label, ...sections.map(([heading, body]) => (
        `## ${heading}\n\n${Array.isArray(body) ? items(body) : body}`
    ))].join("\n\n");
    return { type, title, label, sections, content, filename: `${slug}-${type}` };
}

export default function ProjectDocuments({ brief, originalRequest, answers, summary }) {
    const dialog = useRef(null);
    const exportOptions = useRef(null);
    const [documentPreview, setDocumentPreview] = useState(null);
    const [exporting, setExporting] = useState(false);
    const [exportError, setExportError] = useState("");

    function openDocument(type) {
        exportOptions.current?.hidePopover();
        setExportError("");
        setDocumentPreview(generateProjectDocument(type, brief, originalRequest, answers, summary));
        dialog.current?.showModal();
    }

    async function downloadDocument(format) {
        setExporting(true);
        setExportError("");
        try {
            const file = format === "pdf" ? await createPdf(documentPreview)
                : format === "docx" ? await createDocx(documentPreview)
                : new Blob([documentPreview.content], { type: "text/markdown;charset=utf-8" });
            const url = URL.createObjectURL(file);
            const link = document.createElement("a");
            link.href = url;
            link.download = `${documentPreview.filename}.${format}`;
            document.body.append(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 30000);
        } catch {
            setExportError("The file could not be created. Try downloading it again.");
        } finally {
            setExporting(false);
        }
    }

    return (
        <>
            <button type="button" className="button button-primary project-export-button" popoverTarget="project-export-options" aria-label="Export" title="Export">
                <i className="bi bi-box-arrow-up" aria-hidden="true" />
                <span className="expand-button-label" aria-hidden="true">Export</span>
            </button>
            <div ref={exportOptions} id="project-export-options" className="project-export-options" popover="auto" role="group" aria-label="Export a document">
                <button type="button" onClick={() => openDocument("brief")}>
                    <i className="bi bi-file-earmark-text" aria-hidden="true" />Project brief
                </button>
                <button type="button" onClick={() => openDocument("srs")}>
                    <i className="bi bi-file-earmark-code" aria-hidden="true" />SRS document
                </button>
            </div>
            <dialog ref={dialog} className="project-document-dialog" aria-labelledby="project-document-title">
                <header className="card-heading">
                    <h2 id="project-document-title">{documentPreview?.label}</h2>
                    <button type="button" className="icon-button" onClick={() => dialog.current.close()} aria-label="Close document preview"><i className="bi bi-x-lg" aria-hidden="true" /></button>
                </header>
                {documentPreview && (
                    <>
                        <pre>{documentPreview.content}</pre>
                        <div className="brief-actions">
                            <button type="button" className="button button-primary" disabled={exporting} onClick={() => downloadDocument("pdf")}>Download PDF</button>
                            <button type="button" className="button button-secondary" disabled={exporting} onClick={() => downloadDocument("docx")}>Download Word (.docx)</button>
                            {documentPreview.type === "srs" && <button type="button" className="button button-secondary" disabled={exporting} onClick={() => downloadDocument("md")}>Download Markdown</button>}
                        </div>
                        {exporting && <p className="project-download-status" role="status">Creating file…</p>}
                        {exportError && <p className="project-download-status" role="alert">{exportError}</p>}
                    </>
                )}
            </dialog>
        </>
    );
}
