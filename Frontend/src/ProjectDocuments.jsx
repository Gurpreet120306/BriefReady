import { evidence, pending, proposal, disclaimer, pdfText } from "./briefEvidence.js";
import { useAuth } from "./authContext";
import { profileStorageKey, useProfileDetails } from "./profileDetails";
import { srsPreview, srsPdf } from "./srsExport";
import { useEffect, useRef, useState } from "react";
import { createDocx } from "./projectFileExports";
import { API_BASE_URL } from "./briefApi";

const DOCUMENT_GENERATORS = {
    brief: { label: "Generate AI brief", title: "AI-generated project brief", path: "build-document", icon: "bi-file-earmark-text" },
    srs: { label: "Generate AI SRS", title: "AI-generated SRS", path: "srs", icon: "bi-file-earmark-code" },
};

export default function ProjectDocuments({ brief, originalRequest, answers, summary, edited }) {
    const { user } = useAuth();
    const profile = useProfileDetails(profileStorageKey(user));
    const dialog = useRef(null);
    const exportOptions = useRef(null);
    const [documentPreview, setDocumentPreview] = useState(null);
    const [exporting, setExporting] = useState(false);
    const [exportError, setExportError] = useState("");
    const [documentType, setDocumentType] = useState("brief");
    const [generating, setGenerating] = useState(false);
    const running = useRef(null);
    const generator = DOCUMENT_GENERATORS[documentType];

    useEffect(() => () => running.current?.abort(), []);

    async function generateDocument(type) {
        if (exporting || running.current) return;
        exportOptions.current?.hidePopover();
        setDocumentType(type);
        setDocumentPreview(null);
        setExportError("");
        if (!dialog.current.open) dialog.current.showModal();

        if (!brief.id) {
            setExportError("Save a project before generating this document.");
            return;
        }

        const controller = new AbortController();
        running.current = controller;
        setGenerating(true);
        try {
            const clarifications = answers
                .filter(({ question }) => !["Requested brief changes", "Current project brief"].includes(question))
                .map(({ question, answer }) => `${question} — ${answer}`)
                .join("\n");
            const path = DOCUMENT_GENERATORS[type].path;
            const response = await fetch(`${API_BASE_URL}/api/v1/briefs/${encodeURIComponent(brief.id)}/${path}`, {
                method: "POST",
                credentials: "include",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ summary, version: brief.version, original: originalRequest || "", clarifications }),
                signal: controller.signal,
            });
            const data = await response.json().catch(() => null);
            if (controller.signal.aborted) return;
            const valid = type === "brief" ? data?.overview?.length : data?.functions?.length;
            if (!response.ok || !valid) {
                throw new Error(typeof data?.detail === "string" ? data.detail : "The AI document could not be generated. Try again.");
            }
            const facts = evidence(brief, originalRequest, answers, summary, profile.displayName || user?.name, edited);
            setDocumentPreview(type === "brief" ? clientPreview(data, facts) : srsPreview(data, brief, facts));
        } catch (error) {
            if (!controller.signal.aborted) setExportError(error.message || "The AI document could not be generated.");
        } finally {
            if (running.current === controller) {
                running.current = null;
                setGenerating(false);
            }
        }
    }

    function cancelGeneration() {
        if (dialog.current?.open) return;
        running.current?.abort();
        running.current = null;
        setGenerating(false);
    }

    async function downloadDocument(format) {
        setExporting(true);
        setExportError("");
        try {
            const file = format === "pdf"
                ? await (documentPreview.type === "ai-srs" ? srsPdf(documentPreview) : buildPdf(documentPreview))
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
            <button type="button" className="project-export-button" popoverTarget="project-export-options" aria-label="Export">
                <i className="bi bi-box-arrow-up" aria-hidden="true" />
                <span className="expand-button-label" aria-hidden="true">Export</span>
            </button>
            <div ref={exportOptions} id="project-export-options" className="project-export-options" popover="auto" role="group" aria-label="Export a document">
                {Object.entries(DOCUMENT_GENERATORS).map(([type, { label, icon }]) => (
                    <button key={type} type="button" onClick={() => generateDocument(type)}>
                        <i className={`bi ${icon}`} aria-hidden="true" />{label}
                    </button>
                ))}
            </div>
            <dialog ref={dialog} className="project-document-dialog" aria-labelledby="project-document-title" onClose={cancelGeneration}>
                <header className="card-heading">
                    <h2 id="project-document-title">{generator.title}</h2>
                    <button type="button" className="icon-button" onClick={() => dialog.current.close()} aria-label="Close document preview"><i className="bi bi-x-lg" aria-hidden="true" /></button>
                </header>
                {generating && <p role="status">{documentType === "brief" ? "Generating your project brief…" : "Generating your SRS…"}</p>}
                {!documentPreview && exportError && (
                    <>
                        <p className="project-download-status" role="alert">{exportError}</p>
                        {brief.id && <button className="button button-secondary" type="button" onClick={() => generateDocument(documentType)}>Retry</button>}
                    </>
                )}
                {documentPreview && (
                    <>
                        <pre>{documentPreview.content}</pre>
                        <div className="brief-actions">
                            <button type="button" className="button button-primary" disabled={exporting || generating} onClick={() => downloadDocument("pdf")}>Download PDF</button>
                            <button type="button" className="button button-secondary" disabled={exporting || generating} onClick={() => downloadDocument("docx")}>Download Word (.docx)</button>
                            {documentPreview.type === "ai-srs" && <button type="button" className="button button-secondary" disabled={exporting || generating} onClick={() => downloadDocument("md")}>Download Markdown</button>}
                        </div>
                        {exporting && <p className="project-download-status" role="status">Creating file…</p>}
                        {exportError && <p className="project-download-status" role="alert">{exportError}</p>}
                    </>
                )}
            </dialog>
        </>
    );
}

async function buildPdf(preview) {
    const [{default:pdfMake},{default:fonts}] = await Promise.all([
        import("pdfmake/build/pdfmake.js"), import("pdfmake/build/vfs_fonts.js"),
    ]);
    pdfMake.addVirtualFileSystem(fonts);
    return pdfMake.createPdf(pdfDefinition(preview)).getBlob();
}

function clientPreview(doc, facts) {
    const m = facts.meta, name = m.project;
    const decisions = facts.issues.slice(0,5);
    const sign = decisions.length || m.launch === pending || m.budget === "To be agreed"
        ? "Preliminary Scope Acknowledgement" : "Scope acknowledgement";
    const note = "Acknowledgement records review only. Outstanding requirements, costs and dates still require agreement.";
    const dates = m.dates;
    const amounts = [m.budget,"To be agreed","To be agreed"];
    const exclusions = facts.negatives.length ? facts.negatives : [pending];
    const scope = [...new Set([...facts.requirements,...facts.deliverables])];
    const decisionsText = decisions.length ? decisions : ["No outstanding client decisions recorded in this brief."];
    const phaseNames = ["Discovery", "Design", "Build", "Testing", "Launch", "Support"];
    const sections = [
        ["Project details",["Client — "+m.client,"Project — "+name,"Date — "+m.date,"Version — "+m.version,"Prepared by — "+m.author]],
        ["Confirmed scope",scope.length ? scope : [pending]],
        ["Current brief",facts.summary],
        ["At a glance", [doc.subtitle, ...doc.overview].join("\n\n")],
        ["The problem and the goal", [doc.problem, doc.goal, doc.success].join("\n\n")],
        [proposal, doc.features.map((row) => row.join(" · "))],
        ["Exclusions",exclusions], ["Future scope for review",doc.later],
        ["How it will work", doc.journey.join(" → ")],
        ["Proposed timeline", doc.phases.map((row, index) => [phaseNames[index], ...row, dates[index]].join(" · "))],
        ["Proposed responsibilities", doc.responsibilities.map((row) => row.join(" · "))],
        ["Investment",doc.costs.map((v,i)=>v+" · "+amounts[i])],
        ["Risks and assumptions", doc.risks.map((row) => row.join(" · "))],
        ["Communication for review", doc.contact], ["Decisions Required from the Client",decisionsText],
        ["Proposed next steps", doc.actions], [sign,[note,disclaimer,"Name __________    Signature __________    Date __________"]],
    ];
    const content = sections.map(([heading, body]) => [heading, ...(Array.isArray(body) ? body : [body])].join("\n\n")).join("\n\n");
    return { type: "build", label: "Client project brief", title: name || "Project brief", doc, name, sections, content, summary:facts.summary, m, dates, amounts, decisionsText, sign, note, scope, exclusions,
        filename:(name || "Project").replace(/[^\p{L}\p{N}]+/gu,"-").slice(0,64)+"-client-brief"};
}

function pdfDefinition({doc:d,name,summary,m:metadata,dates,amounts,decisionsText,sign,note,scope,exclusions},compact=false) {
    const navy="#0B2545",blue="#1D6FB8",ink="#1F2933",pale="#F3F6F9",white="#FFFFFF",m=42.52,w=595.28-2*m;
    const heading=(text,first=false)=>({text,bold:true,color:navy,fontSize:14,margin:[0,first?0:14,0,6],...(first?{pageBreak:"before"}:{})});
    const pad=compact?4:5;
    const layout={paddingTop:()=>pad,paddingBottom:()=>pad,paddingLeft:()=>pad,paddingRight:()=>pad,
        vLineWidth:()=>0,hLineWidth:()=>0.5,hLineColor:()=>"#D5DCE4"};
    const table=(labels,rows,widths)=>({table:{widths,headerRows:1,dontBreakRows:false,
        body:[labels,...rows].map((row,i)=>row.map(text=>({text:pdfText(text),color:i?ink:white,bold:!i,fillColor:i?(i%2?pale:white):navy})))},layout});
    const flat={...layout,hLineWidth:()=>0,paddingLeft:()=>0,paddingRight:()=>0,paddingTop:()=>0,paddingBottom:()=>0};
    const pair=(label,text)=>({columns:[{text:label,width:116,color:blue,bold:true},{text}],columnGap:8});
    const pairs=(labels,values)=>labels.map((label,i)=>({...pair(label,values[i]),margin:[0,i?(compact?4:8):0,0,0]}));
    const meta=(label,value="")=>({stack:[{text:label,bold:true,color:navy},{text:pdfText(value||pending),margin:[0,3,0,0]}]});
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
            [{...meta("Client",metadata.client),colSpan:2},"",{...meta("Project",name),colSpan:3},"",""],
            [meta("Date",metadata.date),meta("Version",metadata.version),{...meta("Prepared by",metadata.author),colSpan:3},"",""]
        ]}},
        heading("Draft overview"),...pairs(["Project","Who it is for","Why it matters","What we need"],d.overview),
        heading("Problem and proposed success check"),...pairs(["The problem","Our goal","Success check"],[d.problem,d.goal,d.success]),
        heading("Current editable brief"),{text:pdfText(summary)},
        heading("Confirmed scope"),{ul:(scope.length ? scope : [pending]).map(pdfText)},
        heading(proposal),...cards,
        heading("Exclusions and future scope"),{ul:exclusions.map(pdfText),markerColor:blue},
        {text:"Future scope for review · "+d.later,margin:[0,5,0,0]},
        heading("Proposed user journey"),flow,
        heading("Proposed timeline"),table(["Phase","What you will see","Your approval","Date"],d.phases.map((row,i)=>[phases[i],...row,dates[i]]),[65,"*","*",100]),
        heading("Proposed responsibilities"),table(["Team · pending agreement","Client · pending agreement"],d.responsibilities,["*","*"]),
        heading("Investment"),table(["Cost item","What to agree","Amount"],d.costs.map((v,i)=>[["Budget / cap","Payment terms","Ongoing costs"][i],v,amounts[i]]),[92,"*",115]),
        heading("Risks and proposed responses"),table(["What could happen","Proposed response"],d.risks,["*","*"]),
        heading("Communication for review"),...pairs(["Meetings","Progress updates","Change requests"],d.contact),
        heading("Decisions Required from the Client"),{ol:decisionsText.map(pdfText)},
        heading("Proposed next steps"),...d.actions.map((text,i)=>({columns:[{text:String(i+1)+".",width:20,bold:true,color:blue},{text}],margin:[0,i?4:0,0,0]})),
        {unbreakable:true,stack:[heading(sign),{text:note},
        {text:disclaimer,fontSize:9,color:navy,margin:[0,6,0,4]},
        {columns:["Name","Signature","Date"].map(text=>({stack:[{text,bold:true,color:navy},{canvas:[{type:"line",x1:0,x2:(w-24)/3,y1:22,y2:22,lineColor:navy,lineWidth:.6}]}]})),columnGap:12,margin:[0,8,0,0]}]}
    ];
    return {info:{title:"Project Brief",subject:d.subtitle},pageSize:"A4",pageMargins:[m,70,m,70],
        defaultStyle:{font:"Roboto",fontSize:10.5,color:ink,lineHeight:1.11,fontFeatures:["-liga"]},
        header:n=>n===1?null:{margin:[m,m,m,0],stack:[{text:"Project Brief",bold:true,color:navy,margin:[0,0,0,5]},line]},
        footer:(n,total)=>({margin:[m,4,m,0],stack:[line,{columns:[{text:"Confidential"},{text:"Page "+n+" of "+total,alignment:"right"}],color:navy,margin:[0,5,0,0]}]}),
        content};
}
