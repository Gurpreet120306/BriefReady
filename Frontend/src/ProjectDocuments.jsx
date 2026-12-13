import { useRef, useState } from "react";
import { createDocx, createPdf } from "./projectFileExports";
import { API_BASE_URL } from "./briefApi";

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
    const [generating, setGenerating] = useState(false);
    const running = useRef(null);
    const cached = useRef(null);

    async function buildBrief() {
        exportOptions.current?.hidePopover();
        running.current?.abort();
        const controller = new AbortController();
        running.current = controller;
        setDocumentPreview(null);
        setExportError("");
        setGenerating(true);
        dialog.current?.showModal();
        try {
            if (!brief.id) throw new Error("Save a project before creating a professional build brief.");
            const body = JSON.stringify({
                summary, version: brief.version, original: originalRequest || "",
                clarifications: clarificationText(answers.filter(a => !["Requested brief changes", "Current project brief"].includes(a.question))).join("\n"),
            });
            const key = "briefready-build:" + brief.id;
            if (cached.current?.source === key + body) {
                setDocumentPreview(cached.current.preview);
                return;
            }
            const response = await fetch(API_BASE_URL + "/api/v1/briefs/" + encodeURIComponent(brief.id) + "/build-document", {
                method: "POST", credentials: "include", headers: {"Content-Type":"application/json"},
                body, signal: controller.signal,
            });
            const doc = await response.json().catch(() => null);
            if (controller.signal.aborted) return;
            if ([429,502,503,504].includes(response.status) && summary?.trim()) {
                const basic = basicPreview(brief, summary);
                basic.warning = typeof doc?.detail === "string" ? doc.detail : "Build service unavailable (HTTP " + response.status + ").";
                setDocumentPreview(basic);
                return;
            }
            if (!response.ok || !doc?.sections) throw new Error(typeof doc?.detail === "string" ? doc.detail : "Check your sign-in, brief length and build export API.");
            const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body));
            if (controller.signal.aborted) return;
            const hash = Array.from(new Uint8Array(digest)).join("-");
            let revision = 1;
            let history = [];
            try {
                const old = JSON.parse(localStorage.getItem(key));
                revision = old?.revision ? old.revision + Number(old.hash !== hash) : 1;
                history = (old?.history || []).slice(-3);
                if (old?.hash !== hash) history.push("v" + brief.version + "." + (revision-1) + "   /   " +
                    new Date().toLocaleDateString("en-GB") + (old ? "   /   Updated project inputs" : "   /   Initial export"));
                localStorage.setItem(key, JSON.stringify({revision, hash, history}));
            } catch { /* Browser storage may be unavailable. */ }
            const preview = buildPreview(doc, brief.title, brief.version, revision, history);
            cached.current = {source:key + body, preview};
            setDocumentPreview(preview);
        } catch (error) {
            if (controller.signal.aborted) return;
            if (error instanceof TypeError && summary?.trim()) {
                const basic = basicPreview(brief, summary);
                basic.warning = "Could not complete the build export. Check the backend connection.";
                setDocumentPreview(basic);
            } else setExportError(error.message || "Unable to generate the build brief.");
        } finally {
            if (running.current === controller) setGenerating(false);
        }
    }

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
            const file = documentPreview.type === "build" ? await buildPdf(documentPreview)
                : format === "pdf" ? await createPdf(documentPreview)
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
                <button type="button" onClick={buildBrief}>
                    <i className="bi bi-file-earmark-pdf" aria-hidden="true" />Professional build brief (AI)
                </button>
                <button type="button" onClick={() => openDocument("brief")}>
                    <i className="bi bi-file-earmark-text" aria-hidden="true" />Project brief
                </button>
                <button type="button" onClick={() => openDocument("srs")}>
                    <i className="bi bi-file-earmark-code" aria-hidden="true" />SRS document
                </button>
            </div>
            <dialog ref={dialog} className="project-document-dialog" aria-labelledby="project-document-title" onClose={() => running.current?.abort()}>
                <header className="card-heading">
                    <h2 id="project-document-title">{documentPreview?.label || "Professional build brief"}</h2>
                    <button type="button" className="icon-button" onClick={() => dialog.current.close()} aria-label="Close document preview"><i className="bi bi-x-lg" aria-hidden="true" /></button>
                </header>
                {generating && <p role="status">Preparing your project-specific build brief…</p>}
                {!documentPreview && exportError && <p role="alert">{exportError} <button type="button" onClick={buildBrief}>Retry</button></p>}
                {documentPreview && (
                    <>
                        {documentPreview.warning && <div role="alert" style={{padding:12, background:"var(--rose)",borderRadius:8}}>
                            {documentPreview.warning} This basic PDF contains the editable brief only.
                            <button type="button" disabled={exporting} className="button button-secondary" onClick={buildBrief}>Retry AI generation</button>
                        </div>}
                        <pre>{documentPreview.content}</pre>
                        <div className="brief-actions">
                            <button type="button" className="button button-primary" disabled={exporting} onClick={() => downloadDocument("pdf")}>Download PDF</button>
                            {documentPreview.type !== "build" && <button type="button" className="button button-secondary" disabled={exporting} onClick={() => downloadDocument("docx")}>Download Word (.docx)</button>}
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

const parts = ["Project overview", "Product requirements", "Experience & architecture", "Execution & acceptance"];
const headings = [
    "Executive summary", "Business objectives", "Target audience", "Success measures",
    "Functional requirements", "Pages, components and navigation", "Core user journey", "Scope and exclusions",
    "UI and UX direction", "Technical implementation", "Data and permissions", "Non-functional requirements",
    "Implementation roadmap", "Acceptance criteria", "Handover deliverables", "Assumptions, risks and approval",
];
const tables = {
    "04": [["Metric","Expected outcome","Validation method"], [104,"*","*"]],
    "05": [["ID","Feature","Required behavior","Priority¹","Outcome"], [40,78,"*",54,95]],
    "13": [["Phase","Tasks and dependencies","Deliverable"], [90,"*",125]],
};

function basicPreview(brief, summary) {
    const rows = [];
    let remaining = summary.trim();
    while (remaining.length > 350) {
        const space = remaining.lastIndexOf(" ",350);
        let end = space > 180 ? space : 350;
        if (/[\uD800-\uDBFF]/.test(remaining[end - 1])) end--;
        rows.push([remaining.slice(0,end)]);
        remaining = remaining.slice(end).trimStart();
    }
    if (remaining) rows.push([remaining]);
    const preview = buildPreview({title:brief.title || "Project brief",request_type:"Basic export — no AI analysis",sections:{"01":rows}},
        "",brief.version || 1,1);
    return {...preview,label:"Basic project brief",filename:preview.filename+"-basic",basic:true};
}

function buildPreview(doc, project, version, revision, history = []) {
    const date = new Date().toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric"});
    const tag = "v" + version + "." + (revision - 1);
    const meta = [project, doc.request_type, doc.owner && "Owner: " + doc.owner, date, tag, "Draft — For Review"].filter(Boolean).join("   /   ");
    const groups = [];
    let last = -1;
    let visiblePart = 0;
    for (const id of Object.keys(doc.sections).sort()) {
        const part = Math.floor((Number(id)-1)/4);
        const label = part === last ? "" : "PART " + "ABCD"[visiblePart++] + "    /    " + parts[part].toUpperCase();
        last = part;
        const rows = doc.sections[id].map((row,i) => id === "05" ? ["REQ-" + String(i+1).padStart(2,"0"), ...row] : row);
        const note = id === "05" ? "¹ Priorities are proposed unless explicitly approved." : "";
        groups.push({id, label, name:String(groups.length + 1).padStart(2, "0")+"   /   "+headings[Number(id)-1], rows, note});
    }
    if (history.length > 1) groups.push({id:"history",name:"Revision history",rows:history.map(line=>[line])});
    const content = [doc.title,meta,...groups.flatMap(g=>[g.label,g.name,tables[g.id]?.[0].join(" | "),...g.rows.map(r=>r.join(" | ")),g.note])].filter(Boolean).join("\n\n");
    return {type:"build", label:"Professional build brief", title:doc.title, meta, tag, groups, content,
        filename:(doc.title.replace(/[^\p{L}\p{N}]+/gu,"-").slice(0,65) || "Project")+"-build-"+tag};
}

async function buildPdf(preview) {
    const [{default:pdfMake},{default:fonts}] = await Promise.all([
        import("pdfmake/build/pdfmake.js"), import("pdfmake/build/vfs_fonts.js"),
    ]);
    pdfMake.addVirtualFileSystem(fonts);
    return pdfMake.createPdf(pdfDefinition(preview)).getBlob();
}

function pdfDefinition({title,meta,tag,groups,basic}) {
    const navy="#162E46", accent="#9B3927", muted="#536779";
    const content = [
        {text:basic ? "BASIC PROJECT BRIEF" : "PROFESSIONAL BUILD BRIEF",bold:true,color:accent,fontSize:10,characterSpacing:1.1},
        {text:title,fontSize:25,bold:true,color:navy,margin:[0,5,0,6]},
        {text:meta,color:muted,fontSize:9,margin:[0,0,0,8]},
    ];
    for (const {label,id,name,rows,note} of groups) {
        const stack = [];
        if (label) stack.push({text:label,fontSize:9,bold:true,color:accent,characterSpacing:0.8,margin:[0,6,0,5]});
        stack.push({text:name,bold:true,fontSize:15,color:navy,margin:[0,0,0,6]});
        const heading = {stack,margin:[0,12,0,0],headlineLevel:1};
        if (tables[id]) {
            const [columns,widths] = tables[id];
            content.push(heading,{
                table:{headerRows:1,keepWithHeaderRows:1,dontBreakRows:true,widths,
                    body:[columns,...rows].map((row,i)=>row.map(value=>({
                        text:value.replace(/(\S{12})(?=\S)/gu,"$1\u200b"), color:i ? navy : "#ffffff", bold:!i, fontSize:9,
                        fillColor:i ? (i%2 ? "#F0F4F7" : "#FAFBFC") : navy,margin:[2,4,2,4],
                    })))},layout:"noBorders",
            });
            if (note) content.push({text:note,fontSize:8,color:muted,margin:[0,4,0,0]});
        } else {
            const paragraphs=rows.map(([text])=>({text,margin:[0,0,0,5]}));
            content.push({unbreakable:true,stack:[heading,paragraphs[0]]},...paragraphs.slice(1));
        }
    }
    return {
        info:{title,subject:"Professional build brief"}, pageSize:"A4",pageOrientation:"portrait",
        pageMargins:[44,58,44,54],defaultStyle:{fontSize:10.5,color:"#243B50",lineHeight:1.2},
        header:{columns:[{text:"BriefReady",bold:true,width:90},{text:title.slice(0,54),alignment:"right"}],margin:[44,23,44,0],fontSize:9,color:muted},
        footer:(p,total)=>({columns:[{text:tag+"    /    Draft — For Review    /    "+title.slice(0,32)},{text:p+"   /   "+total,width:65,alignment:"right"}],margin:[44,15,44,0],fontSize:8,color:muted}),
        pageBreakBefore:(node,layout)=>node.headlineLevel===1 && !layout.getFollowingNodesOnPage().length,
        content,
    };
}
