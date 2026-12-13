import { pending, proposal, disclaimer, pdfText, openQuestions } from "./briefEvidence.js";
const id=(prefix,i)=>prefix+"-"+String(i+1).padStart(2,"0");
const grid=(title,headers,rows,widths)=>({title,headers,rows,widths});
const prose=(title,text)=>({title,text});
export function srsPreview(d,brief,facts){
    const meta=facts.meta, version=meta.version;
    const code=brief.id ? "SRS-"+String(brief.id).slice(-6).toUpperCase() : pending;
    const f=d.functions;
    const trace=f.map((r,i)=>{
        const [label,quote]=facts.trace(r.evidence);
        return [id("FR",i),label+" · "+quote,id("T",i),label==="Pending confirmation" ? "Pending confirmation" : "Pending review"];
    });
    const services=[d.context[2]];
    const issues=[...new Set([...facts.issues,...openQuestions(d.decisions.map(question=>({question})),facts.answers).map(row=>row.question)]
        .map(q=>q.trim()).filter(Boolean))];
    const revision=meta.revised;
    const pages=[
        ["Introduction and overall description",[
            prose("Review status",disclaimer),
            prose("Current editable brief",facts.summary || pending),
            prose("Purpose",d.purpose),prose("Audience",d.audience),
            grid("Objectives",["Objective","Success measure"],d.objectives,[170,"*"]),
            prose("Scope",d.scope),prose("Exclusions",facts.negatives.join("\n") || pending),
            {title:"System context",diagram:[...d.context.slice(0,2),...services]},
            grid("Users and access",["Role","Activity"],d.users,[122,"*"]),
            prose("Environment",d.environment),prose("Constraints",d.constraints),prose("Dependencies",d.dependencies),
            grid("Definitions",["Term","Meaning"],d.glossary,[122,"*"])
        ]],
        ["Functional requirements and acceptance criteria",[
            prose("Acceptance scenarios",proposal),prose("Priority","Must indicates essential scope, Should preferred scope, Could optional work and Won’t deferred work. Priorities await review."),
            grid("Draft requirements for review",["ID","Module","Requirement","Priority","Given / When / Then"],f.map((r,i)=>[
                id("FR",i),r.module,(trace[i][3]==="Pending confirmation"?"Pending confirmation · ":"")+r.shall,r.priority,"Given "+r.given+"\nWhen "+r.when+"\nThen "+r.then
            ]),[36,75,134,42,"*"])
        ]],
        ["External interfaces and non-functional requirements",[
            prose("Design and quality targets",proposal),grid("Proposed interface contracts",["Interface","Expected interaction"],d.interfaces,[125,"*"]),
            grid("Proposed quality targets",["ID","Category","Requirement","Verification method"],d.quality.map((r,i)=>[id("NFR",i),...r]),[45,88,180,"*"]),
            prose("Accessibility","For web journeys, review WCAG 2.2 Level AA criteria, including keyboard use, focus, screen reader feedback and recovery from errors.")
        ]],
        ["Data, security and privacy",[
            prose("Data model and controls",proposal),grid("Proposed data dictionary",["Field","Type and validation","Purpose"],d.data,[116,166,"*"]),
            prose("Retention","Data retention period: "+meta.retention),prose("Migration",d.migration),
            grid("Security review",["Threat category","Project risk","Proposed control"],d.threats,[110,165,"*"]),
            prose("Privacy for review",d.privacy),
            prose("Proposed data checks","Test access with the intended role and an unrelated user. Confirm that rejected actions leave the original record unchanged. Use non-production records and remove personal details from test reports."),
            prose("Review boundary","Confirm applicable privacy obligations and assess relevant OWASP Top 10 risks before release. Record decisions on access, retention and deletion. This draft does not establish compliance.")
        ]],
        ["Verification and release",[
            grid("Verification plan",["Level","Proposed checks","Review evidence"],[
                ["Unit","Test individual rules and boundary conditions.","Expected and actual values."],
                ["Integration","Exercise each external interface and its failure path.","Redacted request and response records."],
                ["System","Run the scenarios in section 2 and measure the targets in section 3.","Test log against the identifiers in section 6."],
                ["Acceptance","Review the primary user journey with the project owner.","Recorded decision and any release conditions."]
            ],[85,225,"*"]),
            prose("Acceptance procedure","For each Given condition, prepare a known starting state. Perform the When action once and compare the observed result with the Then clause. Preserve the before and after state and any relevant transaction references."),
            prose("Failure handling","If a test fails, record the affected requirement, steps to reproduce, actual result and impact. After correction, rerun the scenario and related journeys before closing the defect."),
            prose("Release gate","Verify mandatory requirements, resolve blocking defects and record outstanding risks before seeking approval. No release decision or test outcome is implied."),
            prose("Release planning",proposal),prose("Rollout",d.rollout),prose("Rollback",d.rollback),
            grid("Release decision checklist",["Decision point","Proposed evidence","Action if unresolved"],[
                ["Ready for trial","Test data is isolated and downstream services are configured for trial use.","Keep the trial closed until the environment is verified."],
                ["Ready for release","The owner has reviewed mandatory test results, exceptions and recovery steps.","Hold the release and assign each outstanding issue."],
                ["Continue or restore","Compare observed outcomes with accepted behavior after launch.","Pause affected transactions and follow the recovery plan."]
            ],[106,189,"*"])
        ]],
        ["Traceability, risks, open issues and change control",[
            grid("Traceability",["Requirement","Source","Test","Status"],[...trace,...d.quality.map((r,i)=>[id("NFR",i),"AI-generated proposal · "+r[0],id("Q",i),"Proposed"])],[83,"*",55,95]),
            grid("Risk register",["Risk","Mitigation"],d.risks,["*","*"]),
            prose("Trace key","T identifies the corresponding acceptance scenario in section 2. Q identifies the verification method in section 3. A source describes the originating need, not proof that the feature has been delivered."),
            prose("Open issues",issues.length?issues.map((s,i)=>(i+1)+". "+s).join("\n"):"No additional issues recorded in this draft."),
            prose("Risk decisions","Assign an owner and a review point for each unresolved risk. Record whether the mitigation is accepted, requires more evidence or blocks release."),
            prose("Original client request",facts.original || pending),
            ...facts.answers.map((pair,i)=>prose("Clarification "+(i+1),pair.question+"\n"+pair.answer)),
            prose("Change control","Identify the affected requirements and tests. Review cost, risk and schedule impacts. Obtain a decision before revising the baseline and record the change in the revision history.")
        ]]
    ];
    const sections=pages.map(([heading,blocks],i)=>[(i+1)+". "+heading,blocks.map(b=>[b.title,b.text || b.diagram?.join(" → ") || [b.headers,...b.rows].map(row=>row.join(" | ")).join("\n")].join("\n"))]);
    sections.unshift(["Document details",["Document ID · "+code,"Project · "+meta.project,"Version · "+version,
        "Status · Draft","Owner · "+meta.author,"Export date · "+meta.date,
        "Revision · "+revision+" · "+meta.author,"Approval __________   Signature __________   Date __________"]]);
    const md = text => String(text).replace(/([\\`*_{}[\]<>|#])/g,"\\$1").replaceAll("\n","  \n");
    return {type:"ai-srs",label:"AI-generated SRS • Draft",title:meta.project,code,version,pages,sections,meta,filename:code+"-"+version,
        content:"# "+md(meta.project)+"\n\n"+sections.map(([h,lines])=>"## "+h+"\n\n"+lines.map(md).join("\n\n")).join("\n\n")};
}

export function srsDefinition({pages,title,version,code,meta},pad=4){
    const navy="#0B2545",blue="#1D6FB8",pale="#F3F6F9",ink="#1F2933",m=42.52;
    const rule={canvas:[{type:"line",x1:0,y1:0,x2:510,y2:0,lineColor:"#D5DCE4",lineWidth:.7}]};
    const heading=text=>({text,fontSize:11.5,bold:true,color:navy,headlineLevel:2,margin:[0,8,0,6]});
    const table=(headers,rows,widths)=>({
        table:{headerRows:1,keepWithHeaderRows:1,dontBreakRows:false,widths,
            body:[headers,...rows].map((row,i)=>row.map(text=>({text:pdfText(text),fontSize:9,bold:!i,color:i?ink:"white",fillColor:i?(i%2?pale:"white"):navy})))},
        layout:{paddingTop:()=>pad,paddingBottom:()=>pad,paddingLeft:()=>4,paddingRight:()=>4,hLineWidth:()=>.5,vLineWidth:()=>.5,hLineColor:()=>"#D5DCE4",vLineColor:()=>"#D5DCE4"}
    });
    function diagram(labels){
        if(labels.some(l=>l.length>22 || l.includes("\n"))) return {stack:[heading("System context"),{text:labels.map(pdfText).join(" → ")}]};
        const canvas=[],nodes=[];
        function box(x,y,width,label,dark=false){
            canvas.push({type:"rect",x,y,w:width,h:44,color:dark?navy:pale});
            nodes.push({text:label,width:width-8,alignment:"center",fontSize:9,bold:true,color:dark?"white":navy,relativePosition:{x:x+4,y:y-100+10}});
        }
        function arrow(x,y,end){
            canvas.push({type:"line",x1:x,y1:y,x2:end,y2:y,lineColor:blue,lineWidth:1},
                {type:"polyline",points:[{x:end-5,y:y-3},{x:end,y},{x:end-5,y:y+3}],closePath:true,color:blue});
        }
        box(0,28,120,labels[0]);box(165,28,160,labels[1],true);arrow(120,50,165);
        labels.slice(2).forEach((label,i)=>{
            const y=labels.length===3?28:i*56;
            box(370,y,140,label);
            canvas.push({type:"line",x1:325,y1:50,x2:344,y2:50,lineColor:blue},{type:"line",x1:344,y1:50,x2:344,y2:y+22,lineColor:blue});
            arrow(344,y+22,370);
        });
        canvas.push({type:"line",x1:0,y1:100,x2:1,y2:100,lineColor:"white"});
        return {unbreakable:true,stack:[heading("System context"),{canvas},...nodes.map(n=>({columns:[n]}))]};
    }
    const content=[
        {text:pdfText(title),fontSize:20,bold:true,color:navy,margin:[0,0,0,6]},
        table(["Document ID","Version","Status","Classification","Owner","Date"],[[code,version,"Draft",pending,meta.author,meta.date]],[77,47,40,79,"*",68]),
        heading("Contents"),
        ...pages.map(([s],i)=>({columns:[{text:(i+1)+"   "+s,color:blue,linkToDestination:"s"+i},{text:"",pageReference:"s"+i,alignment:"right",width:32,linkToDestination:"s"+i}],margin:[0,1,0,1]})),
        heading("Revision history"),table(["Version","Description","Author","Date"],[[version,"Draft based on the editable project brief.",meta.author,meta.revised]],[60,"*",95,66]),
        heading("Approvals"),table(["Role","Name","Decision","Signature","Date"],[["","","","",""]],["*","*","*","*",70])
    ];
    pages.forEach(([s,blocks],i)=>{
        content.push({text:(i+1)+"   "+s,id:"s"+i,fontSize:15,bold:true,color:navy,margin:[0,12,0,6],headlineLevel:1});
        for(const b of blocks){
            if(b.diagram)content.push(diagram(b.diagram));
            else if(b.rows)content.push(heading(b.title),table(b.headers,b.rows,b.widths));
            else content.push({stack:[{text:[{text:b.title+"   ",bold:true,color:navy},pdfText(b.text)],margin:[0,5,0,3]}]});
        }
    });
    return {info:{title:"Software Requirements Specification — "+title},pageSize:"A4",pageMargins:[m,68,m,68],
        defaultStyle:{font:"Roboto",fontSize:10,lineHeight:1.067,color:ink},
        header:{stack:[{text:"Software Requirements Specification",bold:true,color:navy,margin:[0,0,0,4]},rule],margin:[m,m,m,0]},
        footer:(n,total)=>({stack:[rule,{columns:[{text:code+"    /    "+version},{text:"Page "+n+" of "+total,alignment:"right"}],margin:[0,4,0,0]}],margin:[m,4,m,0],color:navy}),
        pageBreakBefore:(node,layout)=>node.headlineLevel && !layout.getFollowingNodesOnPage().some(n=>!n.headlineLevel && (n.table || n.canvas || n.text)),
        content};
}

export async function srsPdf(preview){
    const [{default:pdfMake},{default:fonts}]=await Promise.all([import("pdfmake/build/pdfmake.js"),import("pdfmake/build/vfs_fonts.js")]);
    pdfMake.addVirtualFileSystem(fonts);
    let best,delta=Infinity;
    for(const pad of [4,3,2]){
        const def=srsDefinition(preview,pad),footer=def.footer;
        let count=0;
        def.footer=(n,total)=>{count=total;return footer(n,total);};
        const file=await pdfMake.createPdf(def).getBlob();
        if(count<=6)return file;
        if(count<delta){delta=count;best=file;}
    }
    return best;
}


