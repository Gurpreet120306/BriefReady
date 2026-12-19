const id=(prefix,i)=>prefix+"-"+String(i+1).padStart(2,"0");
const grid=(title,headers,rows,widths)=>({title,headers,rows,widths});
const prose=(title,text)=>({title,text});
export function srsPreview(d,brief,savedSections=[]){
    const code="SRS-"+String(brief.id).slice(-6).toUpperCase(),version="v"+brief.version;
    const f=d.functions;
    const source=new Map();
    const trace=f.map((r,i)=>{
        const key=r.evidence.trim().toLowerCase();
        const origin=source.get(key);
        if(!origin)source.set(key,id("FR",i));
        return [id("FR",i),origin?"Same source as "+origin:r.evidence,id("T",i),"Pending review"];
    });
    const pages=[
        ["Introduction and overall description",[
            prose("Purpose",d.purpose),prose("Audience",d.audience),
            grid("Objectives",["Objective","Success measure"],d.objectives,[170,"*"]),
            prose("Scope",d.scope),prose("Exclusions",d.exclusions),
            {title:"System context",diagram:[
                d.context[0], d.context[1],
                d.interfaces.some(row => /payment provider|payment gateway/i.test(row.join(" ")))
                    ? "Payment provider" : "Payment provider\nNot confirmed",
                d.interfaces.some(row => /message service|email service|sms provider/i.test(row.join(" ")))
                    ? "Message service" : "Message service\nNot confirmed",
            ]},
            grid("Users and access",["Role","Activity"],d.users,[122,"*"]),
            prose("Environment",d.environment),prose("Constraints",d.constraints),prose("Dependencies",d.dependencies),
            grid("Definitions",["Term","Meaning"],d.glossary,[122,"*"])
        ]],
        ["Functional requirements and acceptance criteria",[
            prose("Priority","Must indicates essential scope, Should preferred scope, Could optional work and Won’t deferred work. Priorities await review."),
            grid("Requirements",["ID","Module","Requirement","Priority","Given / When / Then"],f.map((r,i)=>[
                id("FR",i),r.module,r.shall,r.priority,"Given "+r.given+"\nWhen "+r.when+"\nThen "+r.then
            ]),[36,65,142,40,"*"])
        ]],
        ["External interfaces and non-functional requirements",[
            grid("Interface contracts",["Interface","Expected interaction"],d.interfaces,[125,"*"]),
            grid("Proposed quality targets",["ID","Category","Requirement","Verification method"],d.quality.map((r,i)=>[id("NFR",i),...r]),[45,88,180,"*"]),
            prose("Accessibility","For web journeys, review WCAG 2.2 Level AA criteria, including keyboard use, focus, screen reader feedback and recovery from errors.")
        ]],
        ["Data, security and privacy",[
            grid("Data dictionary",["Field","Type and validation","Purpose"],d.data,[116,166,"*"]),
            prose("Retention",d.retention),prose("Migration",d.migration),
            grid("Security review",["Threat category","Project risk","Proposed control"],d.threats,[110,165,"*"]),
            prose("Privacy",d.privacy),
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
            prose("Rollout",d.rollout),prose("Rollback",d.rollback),
            grid("Release decision checklist",["Decision point","Proposed evidence","Action if unresolved"],[
                ["Ready for trial","Test data is isolated and downstream services are configured for trial use.","Keep the trial closed until the environment is verified."],
                ["Ready for release","The owner has reviewed mandatory test results, exceptions and recovery steps.","Hold the release and assign each outstanding issue."],
                ["Continue or restore","Compare observed outcomes with accepted behavior after launch.","Pause affected transactions and follow the recovery plan."]
            ],[106,189,"*"])
        ]],
        ["Traceability, risks, open issues and change control",[
            grid("Traceability",["Requirement","Source","Test","Status"],[...trace,...d.quality.map((r,i)=>[id("NFR",i),"Proposed target / "+r[0],id("Q",i),"Proposed"])],[83,"*",55,95]),
            grid("Risk register",["Risk","Mitigation"],d.risks,["*","*"]),
            prose("Trace key","T identifies the corresponding acceptance scenario in section 2. Q identifies the verification method in section 3. A source describes the originating need, not proof that the feature has been delivered."),
            prose("Open issues",d.decisions.length?d.decisions.map((s,i)=>(i+1)+". "+s).join("\n"):"No additional issues recorded in this draft."),
            prose("Risk decisions","Assign an owner and a review point for each unresolved risk. Record whether the mitigation is accepted, requires more evidence or blocks release."),
            prose("Change control","Identify the affected requirements and tests. Review cost, risk and schedule impacts. Obtain a decision before revising the baseline and record the change in the revision history.")
        ]]
    ];
    const savedAnswers = savedSections.find(([title]) => title === "Answered clarifications")?.[1];
    if (savedAnswers?.length) pages[0][1].push(prose("Saved clarifications", savedAnswers.join("\n")));
    const savedDecisions = savedSections.find(([title]) => title === "Open decisions")?.[1];
    if (savedDecisions?.length) {
        const openIssues = pages[5][1].find(({title}) => title === "Open issues");
        openIssues.text = savedDecisions.join("\n");
    }
    const sections=pages.map(([heading,blocks],i)=>[(i+1)+". "+heading,blocks.map(b=>[b.title,b.text || b.diagram?.join(" → ") || [b.headers,...b.rows].map(row=>row.join(" | ")).join("\n")].join("\n"))]);
    return {type:"ai-srs",label:"Software Requirements Specification",title:brief.title || d.title,code,version,pages,sections,
        date:typeof brief.updated_at === "string" ? brief.updated_at.slice(0,10) : "Not recorded",
        filename:code+"-"+version,
        content:"# "+d.title+"\n\n"+sections.map(([h,lines])=>"## "+h+"\n\n"+lines.join("\n\n")).join("\n\n")};
}

export function srsDefinition({pages,title,version,code,date},compact=false){
    const navy="#0B2545",blue="#1D6FB8",pale="#F3F6F9",ink="#1F2933",m=42.52;
    const rule={canvas:[{type:"line",x1:0,y1:0,x2:510,y2:0,lineColor:"#D5DCE4",lineWidth:.7}]};
    const heading=text=>({text,fontSize:11.5,bold:true,color:navy,headlineLevel:2,margin:[0,compact?5:8,0,4]});
    const table=(headers,rows,widths)=>({
        table:{headerRows:1,keepWithHeaderRows:1,dontBreakRows:true,widths,
            body:[headers,...rows].map((row,i)=>row.map(text=>({text,fontSize:9,bold:!i,color:i?ink:"white",fillColor:i?(i%2?pale:"white"):navy})))},
        layout:{paddingTop:()=>4,paddingBottom:()=>4,paddingLeft:()=>4,paddingRight:()=>4,hLineWidth:()=>.5,vLineWidth:()=>.5,hLineColor:()=>"#D5DCE4",vLineColor:()=>"#D5DCE4"}
    });
    function diagram(labels){
        const box = (text,dark=false) => ({
            table:{widths:["*"],body:[[{text,alignment:"center",bold:true,fontSize:9,
                fillColor:dark?navy:pale,color:dark?"white":navy}]]},
            layout:"noBorders",
        });
        const arrow = () => ({width:24,margin:[0,7,0,0],canvas:[
            {type:"line",x1:3,y1:4,x2:21,y2:4,lineColor:blue,lineWidth:1},
            {type:"polyline",points:[{x:7,y:1},{x:3,y:4},{x:7,y:7}],lineColor:blue,lineWidth:1},
            {type:"polyline",points:[{x:17,y:1},{x:21,y:4},{x:17,y:7}],lineColor:blue,lineWidth:1},
        ]});
        return {unbreakable:true,stack:[heading("System context"),{columns:[
            box(labels[0]), arrow(), box(labels[1],true), arrow(),
            {stack:[box(labels[2]),{...box(labels[3]),margin:[0,4,0,0]}]},
        ]}]};
    }
    const content=[
        {text:title,fontSize:20,bold:true,color:navy,margin:[0,0,0,6]},
        table(["Document ID","Version","Status","Classification","Owner","Date"],
            [[code,version,"Draft","Not assigned","Not recorded",date || "Not recorded"]],[93,48,43,83,"*",66]),
        heading("Contents"),
        ...pages.map(([s],i)=>({columns:[{text:(i+1)+"   "+s,color:blue,linkToDestination:"s"+i},{text:"",pageReference:"s"+i,alignment:"right",width:32,linkToDestination:"s"+i}],margin:[0,1,0,1]})),
        heading("Revision history"),table(["Version","Description","Date"],[[version,"SRS draft for the saved project revision.",date || "Not recorded"]],[65,"*",75]),
        heading("Approvals"),{text:"No approval recorded for this SRS."}
    ];
    pages.forEach(([s,blocks],i)=>{
        content.push({text:(i+1)+"   "+s,id:"s"+i,fontSize:15,bold:true,color:navy,margin:[0,12,0,6],headlineLevel:1});
        for(const b of blocks){
            if(compact && ["Definitions","Review boundary","Failure handling","Release decision checklist","Risk decisions"].includes(b.title)) continue;
            if(b.diagram)content.push(diagram(b.diagram));
            else if(b.rows)content.push(heading(b.title),table(b.headers,b.rows,b.widths));
            else content.push({text:[{text:b.title+"   ",bold:true,color:navy},b.text],margin:[0,compact?2:5,0,3]});
        }
    });
    return {info:{title:"Software Requirements Specification — "+title},pageSize:"A4",pageMargins:[m,m,m,m],
        defaultStyle:{font:"Roboto",fontSize:10,lineHeight:1.25,color:ink,fontFeatures:["-liga","-clig"]},
        header:{stack:[{text:"Software Requirements Specification",bold:true,color:navy,margin:[0,0,0,4]},rule],margin:[m,17,m,0]},
        footer:(n,total)=>({stack:[rule,{columns:[{text:code+"    /    "+version},{text:"Page "+n+" of "+total,alignment:"right"}],margin:[0,4,0,0]}],margin:[m,4,m,0],color:navy}),
        pageBreakBefore:(node,layout)=>node.headlineLevel && !layout.getFollowingNodesOnPage().some(n=>!n.headlineLevel && (n.table || n.canvas || n.text)),
        content};
}

export async function srsPdf(preview){
    const [{default:pdfMake},{default:fonts}]=await Promise.all([import("pdfmake/build/pdfmake.js"),import("pdfmake/build/vfs_fonts.js")]);
    pdfMake.addVirtualFileSystem(fonts);
    for(const compact of [false,true]){
        const def=srsDefinition(preview,compact),footer=def.footer;
        let count=0;
        def.footer=(n,total)=>{count=total;return footer(n,total);};
        const file=await pdfMake.createPdf(def).getBlob();
        if(count<=6)return file;
    }
    throw new Error("This SRS exceeds six pages. Shorten repeated detail in the saved brief and generate it again.");
}


