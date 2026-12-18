import { closePopup, dialogDismissal, expandFrom, showDialogFrom } from "./popupMotion";
import { srsPreview, srsPdf } from "./srsExport";
import { useEffect, useRef, useState } from "react";
import { createDocx, createPdf } from "./projectFileExports";
import { API_BASE_URL } from "./briefApi";
import { clarificationText, generateProjectDocument } from "./projectDocumentContent";
import { useAuth } from "./authContext";
import GuestSignupPrompt from "./GuestSignupPrompt";

const exports = {
    brief: { action: "Export Brief", title: "AI project brief", icon: "file-earmark-text", endpoint: "build-document" },
    srs: { action: "Export SRS", title: "AI Software Requirements Specification", icon: "file-earmark-code", endpoint: "srs" },
};

export default function ProjectDocuments({ brief, originalRequest, answers, summary, shared = false }) {
    const { user } = useAuth();
    const dialog = useRef(null);
    const exportButton = useRef(null);
    const exportOptions = useRef(null);
    const running = useRef(null);
    const [type, setType] = useState("brief");
    const [preview, setPreview] = useState(null);
    const [generating, setGenerating] = useState(false);
    const [exporting, setExporting] = useState(false);
    const [error, setError] = useState("");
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
            if (!brief.id) throw new Error("Save the project before exporting a document.");
            const endpoint = exports[nextType].endpoint;
            const response = await fetch(`${API_BASE_URL}/api/v1/briefs/${encodeURIComponent(brief.id)}/${endpoint}`, {
                method: "POST", credentials: "include", signal: controller.signal,
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    summary, version: brief.version, original: originalRequest || "",
                    clarifications: clarificationText(answers.filter(({ question }) =>
                        !["Requested brief changes", "Current project brief"].includes(question))).join("\n"),
                }),
            });
            const data = await response.json().catch(() => null);
            if (controller.signal.aborted) return;
            if (!response.ok || !(nextType === "srs" ? data?.functions?.length : data?.overview?.length)) {
                throw new Error(typeof data?.detail === "string" ? data.detail : "The AI document could not be generated. Try again.");
            }
            setPreview(nextType === "srs" ? srsPreview(data, brief) : clientPreview(data, brief.title));
        } catch (failure) {
            if (!controller.signal.aborted) setError(failure instanceof TypeError
                ? "Could not generate the AI document. Check the connection and try again."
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
            const file = format === "pdf" ? await (shared ? createPdf(preview) : type === "srs" ? srsPdf(preview) : buildPdf(preview))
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
        autoOpen={false} triggerLabel="Export" triggerClassName="button button-primary project-export-button"
        triggerContent={<><i className="bi bi-box-arrow-up" aria-hidden="true" />
            <span className="expand-button-label" aria-hidden="true">Export</span></>}>
        Sign in to export and share your brief as a PDF.
    </GuestSignupPrompt>;

    return (
        <>
            <button ref={exportButton} type="button" className="button button-primary project-export-button"
                popoverTarget="project-export-options" aria-label="Export" title="Export" disabled={exporting}
                onClick={(event) => {
                    if (!exportOptions.current?.matches(":popover-open")) return;
                    event.preventDefault();
                    closePopup(exportOptions.current);
                }}>
                <i className="bi bi-box-arrow-up" aria-hidden="true" />
                <span className="expand-button-label" aria-hidden="true">Export</span>
            </button>
            <div ref={exportOptions} id="project-export-options" className="project-export-options" popover="manual"
                role="group" aria-label="Export a document"
                onToggle={(event) => {
                    if (event.currentTarget.matches(":popover-open")) expandFrom(event.currentTarget, exportButton.current);
                }}>
                {Object.entries(exports).map(([key, { action, icon }]) => (
                    <button key={key} type="button" onClick={(event) => openExport(event, key)}>
                        <i className={`bi bi-${icon}`} aria-hidden="true" />{action}
                    </button>
                ))}
            </div>
            <dialog ref={dialog} className="project-document-dialog" aria-labelledby="project-document-title"
                onClose={() => running.current?.abort()} {...dialogDismissal()}>
                <header className="card-heading">
                    <h2 id="project-document-title">{shared ? preview?.label || "Shared project brief" : option.title}</h2>
                    <button type="button" className="icon-button" onClick={() => closePopup(dialog.current)}
                        aria-label="Close document preview"><i className="bi bi-x-lg" aria-hidden="true" /></button>
                </header>
                {generating && <p role="status">Generating your {option.title}…</p>}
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
                        {exporting && <p className="project-download-status" role="status">Creating file…</p>}
                    </>
                )}
            </dialog>
        </>
    );
}

async function buildPdf(preview) {
    const [{ default: pdfMake }, { default: fonts }] = await Promise.all([
        import("pdfmake/build/pdfmake.js"), import("pdfmake/build/vfs_fonts.js"),
    ]);
    pdfMake.addVirtualFileSystem(fonts);
    return pdfMake.createPdf(pdfDefinition(preview, true)).getBlob();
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
    return {type:"build",label:"AI project brief",doc,name,content,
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
        footer:(n,total)=>({margin:[m,4,m,0],stack:[line,{columns:[{text:"Confidential"},{text:"Page "+n+" of "+total,alignment:"right"}],color:navy,margin:[0,5,0,0]}]}),
        content};
}
