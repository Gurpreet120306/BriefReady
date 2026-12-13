import { srsPreview, srsPdf } from "./srsExport";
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

    async function generateSrs() {
        if (generating || exporting) return;
        const controller = new AbortController();
        running.current = controller;
        setGenerating(true);
        setExportError("");
        try {
            if (!brief.id) throw new Error("Save the project first.");
            const response = await fetch(API_BASE_URL + "/api/v1/briefs/" + encodeURIComponent(brief.id) + "/srs", {
                method:"POST", credentials:"include", signal:controller.signal,
                headers:{"Content-Type":"application/json"},
                body:JSON.stringify({summary,version:brief.version,original:originalRequest || "",
                    clarifications:clarificationText(answers.filter(a=>!["Requested brief changes","Current project brief"].includes(a.question))).join("\n")}),
            });
            const data = await response.json().catch(()=>null);
            if (!response.ok || !data?.functions?.length) throw new Error(typeof data?.detail==="string" ? data.detail : "Check the SRS service and project length.");
            if (!controller.signal.aborted) setDocumentPreview(srsPreview(data,brief));
        } catch(error) {
            if (!controller.signal.aborted) setExportError(error.message);
        } finally {
            if (running.current === controller) setGenerating(false);
        }
    }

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
            if (!brief.id) throw new Error("Save a project before creating a client project brief.");
            const body = JSON.stringify({
                summary, version: brief.version, original: originalRequest || "",
                clarifications: clarificationText(answers.filter(a => !["Requested brief changes", "Current project brief"].includes(a.question))).join("\n"),
            });
            const key = "briefready-client:" + brief.id;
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
            if (!response.ok || !doc?.overview) throw new Error(typeof doc?.detail === "string" ? doc.detail : "Check your sign-in, brief length and build export API.");
            const preview = clientPreview(doc, brief.title);
            cached.current = {source:key + body, preview};
            setDocumentPreview(preview);
        } catch (error) {
            if (controller.signal.aborted) return;
            if (error instanceof TypeError && summary?.trim()) {
                const basic = basicPreview(brief, summary);
                basic.warning = "Could not complete the build export. Check the backend connection.";
                setDocumentPreview(basic);
            } else setExportError(error.message || "Unable to generate the client brief.");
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
            const file = documentPreview.type === "ai-srs" && format === "pdf" ? await srsPdf(documentPreview)
                : documentPreview.type === "build" ? await buildPdf(documentPreview)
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
                    <i className="bi bi-file-earmark-pdf" aria-hidden="true" />Client project brief (AI)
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
                    <h2 id="project-document-title">{documentPreview?.label || "Client project brief"}</h2>
                    <button type="button" className="icon-button" onClick={() => dialog.current.close()} aria-label="Close document preview"><i className="bi bi-x-lg" aria-hidden="true" /></button>
                </header>
                {generating && <p role="status">{documentPreview ? "Generating requirements and acceptance tests…" : "Preparing your client project brief…"}</p>}
                {!documentPreview && exportError && <p role="alert">{exportError} <button type="button" onClick={buildBrief}>Retry</button></p>}
                {documentPreview && (
                    <>
                        {documentPreview.warning && <div role="alert" style={{padding:12, background:"var(--rose)",borderRadius:8}}>
                            {documentPreview.warning} This basic PDF contains the editable brief only.
                            <button type="button" disabled={exporting} className="button button-secondary" onClick={buildBrief}>Retry AI generation</button>
                        </div>}
                        {documentPreview.type === "srs" && (
                            <section aria-label="Engineering template" style={{padding:16,background:"var(--rose)",borderRadius:10}}>
                                <button type="button" className="button button-primary" disabled={generating || exporting} onClick={generateSrs}>Generate SRS from this brief (AI)</button>
                                <p>Uses the saved editable text and clarifications. Review the draft before sharing.</p>
                                <h3 style={{margin:0}}>Reusable SRS template</h3>
                                <p style={{margin:"8px 0 12px"}}>15 fillable pages with example requirements, test cases and approval records. Download a copy for your team.</p>
                                <a className="button button-primary" href={import.meta.env.BASE_URL + "SRS-Template.pdf"} download="SRS-Template.pdf">
                                    <i className="bi bi-file-earmark-pdf" aria-hidden="true" />Download SRS template
                                </a>
                            </section>
                        )}
                        {documentPreview.type === "srs" && <h3 style={{margin:"12px 0 0"}}>Current project specification</h3>}
                        <pre>{documentPreview.content}</pre>
                        <div className="brief-actions">
                            <button type="button" className="button button-primary" disabled={exporting || generating} onClick={() => downloadDocument("pdf")}>Download PDF</button>
                            {documentPreview.type !== "build" && <button type="button" className="button button-secondary" disabled={exporting || generating} onClick={() => downloadDocument("docx")}>Download Word (.docx)</button>}
                            {["srs","ai-srs"].includes(documentPreview.type) && <button type="button" className="button button-secondary" disabled={exporting || generating} onClick={() => downloadDocument("md")}>Download Markdown</button>}
                        </div>
                        {exporting && <p className="project-download-status" role="status">Creating file…</p>}
                        {exportError && <p className="project-download-status" role="alert">{exportError}</p>}
                    </>
                )}
            </dialog>
        </>
    );
}

function basicPreview(brief, summary) {
    return { type:"basic", title:brief.title || "Project brief", label:"Basic project brief", sections:[["Summary",summary]], content:summary, filename:"basic-project-brief" };
}

async function buildPdf(preview) {
    const [{default:pdfMake},{default:fonts}] = await Promise.all([
        import("pdfmake/build/pdfmake.js"), import("pdfmake/build/vfs_fonts.js"),
    ]);
    pdfMake.addVirtualFileSystem(fonts);
    for (const compact of [false, true]) {
        const definition = pdfDefinition(preview, compact);
        const footer = definition.footer;
        let pages = 0;
        definition.footer = (page,total) => {
            pages = total;
            return footer(page,total);
        };
        const file = await pdfMake.createPdf(definition).getBlob();
        if (pages === 3) return file;
    }
    throw new Error("The brief is too long. Shorten the project summary and try again.");
}

function clientPreview(doc, project) {
    const name = !project || /^project brief$/i.test(project) ? "" : project;
    const content = [
        doc.subtitle, "At a glance", ...doc.overview, "The problem and the goal", doc.problem, doc.goal, doc.success,
        "What you will get", ...doc.features.map(row=>row.join(" · ")), "What is not included", "Proposed, for your agreement", doc.excluded, doc.later,
        "How it will work", doc.journey.join(" → "), "Timeline",
        ...doc.phases.map((row,i)=>["Discovery","Design","Build","Testing","Launch","Support"][i]+" · "+row.join(" · ")),
        "Responsibilities", ...doc.responsibilities.map(row=>row.join(" · ")), "Investment", ...doc.costs,
        "Risks and assumptions", ...doc.risks.map(row=>row.join(" · ")), "Keeping in touch", ...doc.contact,
        "Next steps and sign-off", ...doc.actions
    ].join("\n\n");
    return {type:"build",label:"Client project brief",doc,name,content,
        filename:(name || "Project").replace(/[^\p{L}\p{N}]+/gu,"-").slice(0,64)+"-client-brief"};
}

function pdfDefinition({doc:d,name},compact=false) {
    const navy="#0B2545",blue="#1D6FB8",ink="#1F2933",pale="#F3F6F9",white="#FFFFFF",m=42.52,w=595.28-2*m;
    const heading=(text,first=false)=>({text,bold:true,color:navy,fontSize:14,margin:[0,first?0:14,0,6],...(first?{pageBreak:"before"}:{})});
    const pad=compact?4:5;
    const layout={paddingTop:()=>pad,paddingBottom:()=>pad,paddingLeft:()=>pad,paddingRight:()=>pad,
        vLineWidth:()=>0,hLineWidth:()=>0.5,hLineColor:()=>"#D5DCE4"};
    const table=(labels,rows,widths)=>({table:{widths,headerRows:1,dontBreakRows:true,
        body:[labels,...rows].map((row,i)=>row.map(text=>({text,color:i?ink:white,bold:!i,fillColor:i?(i%2?pale:white):navy})))},layout});
    const flat={...layout,hLineWidth:()=>0,paddingLeft:()=>0,paddingRight:()=>0,paddingTop:()=>0,paddingBottom:()=>0};
    const pair=(label,text)=>({columns:[{text:label,width:116,color:blue,bold:true},{text}],columnGap:8});
    const pairs=(labels,values)=>labels.map((label,i)=>({...pair(label,values[i]),margin:[0,i?(compact?4:8):0,0,0]}));
    const meta=(label,value="")=>({stack:[{text:label,bold:true,color:navy},{text:value||" ",margin:[0,3,0,0]}]});
    const card=([text,action,benefit])=>({fillColor:pale,margin:compact?6:8,stack:[
        {text,bold:true,color:blue,margin:[0,0,0,4]},{text:action},{text:benefit,margin:[0,8,0,0]}]});
    const cards=[0,2].map(i=>({margin:[0,i?8:0,0,0],layout:flat,table:{widths:["*",8,"*"],body:[[card(d.features[i]),"",card(d.features[i+1])]]}}));
    const line={canvas:[{type:"line",x1:0,x2:w,y1:0,y2:0,lineWidth:.7,lineColor:"#B4C7D9"}]};
    const flow={stack:[
        {canvas:[{type:"line",x1:w/10,y1:12,x2:w*.9,y2:12,lineColor:blue,lineWidth:1},
            ...d.journey.map((_,i)=>({type:"ellipse",x:w*(i+.5)/5,y:12,r1:12,r2:12,color:blue}))]},
        {columns:d.journey.map((_,i)=>({text:String(i+1),color:white,bold:true,alignment:"center"})),margin:[0,-19,0,12]},
        {columns:d.journey.map(text=>({text,bold:true,color:navy,alignment:"center",margin:[2,0,2,0]}))}
    ],margin:[0,4,0,0]};
    const phases=["Discovery","Design","Build","Testing","Launch","Support"];
    const content=[
        {margin:[0,m-70,0,0],layout:flat,table:{widths:["*"],body:[[{fillColor:navy,columns:[
            {text:"Project Brief",fontSize:24,bold:true,color:white,width:185},
            {text:d.subtitle,color:white,alignment:"right",margin:[0,7,0,0]}
        ],margin:[12,8,12,8]}]]}},
        {margin:[0,8,0,0],layout:{...layout,paddingLeft:()=>0},table:{widths:["*","*","*", "*","*"],body:[
            [{...meta("Client"),colSpan:2},"",{...meta("Project",name),colSpan:3},"",""],
            [meta("Date"),meta("Version"),{...meta("Prepared by"),colSpan:3},"",""]
        ]}},
        heading("At a glance"),...pairs(["What we will build","Who it is for","Why it matters","What we need"],d.overview),
        heading("The problem and the goal"),...pairs(["The problem","Our goal","Success check"],[d.problem,d.goal,d.success]),
        heading("What you will get"),...cards,
        heading("What is not included",true),{text:"Proposed, for your agreement",bold:true,color:blue,margin:[0,0,0,4]},
        {ul:[d.excluded,d.later],markerColor:blue},
        heading("How it will work"),flow,
        heading("Timeline"),table(["Phase","What you will see","Your approval","Date"],d.phases.map((row,i)=>[phases[i],...row,""]),[68,"*","*",58]),
        heading("Responsibilities"),table(["What we will do","What you will provide"],d.responsibilities,["*","*"]),
        heading("Investment",true),table(["Cost item","What to agree","Amount"],d.costs.map((v,i)=>[["Project work","Payment milestone","Ongoing costs"][i],v,""]),[102,"*",75]),
        heading("Risks and how we will handle them"),table(["What could happen","How we will respond"],d.risks,["*","*"]),
        heading("Keeping in touch"),...pairs(["Meetings","Progress updates","Change requests"],d.contact),
        heading("Next steps"),...d.actions.map((text,i)=>({columns:[{text:String(i+1)+".",width:20,bold:true,color:blue},{text}],margin:[0,i?4:0,0,0]})),
        heading("Sign-off"),{text:"Your signature approves the work described here. We will agree costs and dates separately."},
        {columns:["Name","Signature","Date"].map(text=>({stack:[{text,bold:true,color:navy},{canvas:[{type:"line",x1:0,x2:(w-24)/3,y1:22,y2:22,lineColor:navy,lineWidth:.6}]}]})),columnGap:12,margin:[0,8,0,0]}
    ];
    return {info:{title:"Project Brief",subject:d.subtitle},pageSize:"A4",pageMargins:[m,70,m,70],
        defaultStyle:{font:"Roboto",fontSize:10.5,color:ink,lineHeight:1.11,fontFeatures:["-liga"]},
        header:n=>n===1?null:{margin:[m,m,m,0],stack:[{text:"Project Brief",bold:true,color:navy,margin:[0,0,0,5]},line]},
        footer:n=>({margin:[m,4,m,0],stack:[line,{columns:[{text:"Confidential"},{text:"Page "+n+" of 3",alignment:"right"}],color:navy,margin:[0,5,0,0]}]}),
        content};
}
