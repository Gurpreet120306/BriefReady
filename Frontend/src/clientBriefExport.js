const navy = "#0B2545";
const blue = "#1D6FB8";
const pale = "#F3F6F9";
const ink = "#1F2933";
const margin = 15 * 72 / 25.4;
const width = 595.28 - 2 * margin;

export function clientBriefPreview(document, brief, savedDocument) {
    const savedSection = (name) => savedDocument.sections.find(([heading]) => heading === name)?.[1] ?? [];
    const sections = [
        ["At a glance", document.overview],
        ["The problem and the goal", [document.problem, document.goal, document.success]],
        ["What you will get", document.features.map((row) => row.join(" — "))],
        ["What is not included", ["Proposed, for your agreement", document.excluded, document.later]],
        ["How it will work", document.journey],
        ["Timeline", document.phases.map((row) => row.join(" — "))],
        ["Responsibilities", document.responsibilities.map((row) => row.join(" — "))],
        ["Investment", document.costs],
        ["Risks and how we will handle them", document.risks.map((row) => row.join(" — "))],
        ["Keeping in touch", document.contact],
        ["Next steps", document.actions],
        ["Sign-off", "Approval pending."],
    ];
    const answers = savedSection("Answered clarifications");
    const decisions = savedSection("Open decisions");
    if (answers.length) sections.push(["Saved clarifications", answers]);
    if (decisions.length) sections.push(["Open decisions", decisions]);
    const content = [`# ${savedDocument.title}`, ...sections.map(([heading, body]) =>
        `## ${heading}\n\n${Array.isArray(body) ? body.map((line) => "- " + line).join("\n") : body}`,
    )].join("\n\n");
    return { ...savedDocument, type: "ai-brief", document, sections, content, answers, decisions,
        version: brief.version, date: brief.updated_at?.slice(0, 10) || "Not recorded" };
}

export function clientBriefDefinition(preview, compact = false) {
    const { document: doc, title, version, date, answers, decisions } = preview;
    const gap = compact ? 5 : 8;
    const phases = ["Discovery", "Design", "Build", "Testing", "Launch", "Support"];
    const heading = (text, newPage = false) => ({
        text, bold: true, color: navy, fontSize: 14, headlineLevel: 1,
        margin: [0, newPage ? 0 : 14, 0, 6], ...(newPage ? { pageBreak: "before" } : {}),
    });
    const line = (label, value) => ({
        text: [{ text: label + "  ", bold: true, color: navy }, value], margin: [0, 0, 0, gap],
    });
    const table = (headers, rows, widths) => ({
        table: { widths, headerRows: 1, keepWithHeaderRows: 1, dontBreakRows: true,
            body: [headers, ...rows].map((row, index) => row.map((text) => ({
                text, bold: index === 0, color: index === 0 ? "white" : ink,
                fillColor: index === 0 ? navy : index % 2 ? pale : "white",
            }))) },
        layout: { paddingTop: () => 5, paddingBottom: () => 5, paddingLeft: () => 5, paddingRight: () => 5,
            hLineWidth: () => 0.5, vLineWidth: () => 0, hLineColor: () => "#D5DCE4" },
    });
    const panel = (stack) => ({
        table: { widths: ["*"], body: [[{ stack, fillColor: pale }]] },
        layout: { hLineWidth: () => 0, vLineWidth: () => 0,
            paddingTop: () => 8, paddingBottom: () => 8, paddingLeft: () => 8, paddingRight: () => 8 },
    });
    const cards = [0, 2].map((start) => ({
        columnGap: 8, margin: [0, 0, 0, 8],
        columns: doc.features.slice(start, start + 2).map(([name, action, benefit]) => ({
            width: "*", ...panel([
                { text: name, bold: true, color: blue, margin: [0, 0, 0, 4] },
                { text: action }, { text: benefit, margin: [0, 4, 0, 0] },
            ]),
        })),
    }));
    const steps = {
        columnGap: 8, columns: doc.journey.map((step, index) => ({
            width: "*", ...panel([
                { text: String(index + 1), alignment: "center", bold: true, color: blue },
                { text: step, alignment: "center", bold: true, color: navy },
            ]),
        })),
    };
    const rule = { canvas: [{ type: "line", x1: 0, y1: 0, x2: width, y2: 0, lineColor: "#D5DCE4", lineWidth: 0.7 }] };
    return {
        pageSize: "A4", pageMargins: [margin, margin, margin, margin],
        info: { title, subject: "Client project brief" },
        defaultStyle: { font: "Roboto", fontSize: 10.5, lineHeight: 1.3, color: ink, fontFeatures: ["-liga", "-clig"] },
        header: { text: title, bold: true, color: navy, fontSize: 9, margin: [margin, 17, margin, 0] },
        footer: (page, count) => ({ stack: [rule, { columns: ["Confidential",
            { text: `Page ${page} of ${count}`, alignment: "right" }], margin: [0, 4, 0, 0] }],
            fontSize: 9, color: navy, margin: [margin, 5, margin, 0] }),
        pageBreakBefore: (node, following) => Boolean(node.headlineLevel && !following.getFollowingNodesOnPage().length),
        content: [
            { table: { widths: ["*"], body: [[{ fillColor: navy, stack: [
                { text: "Project brief", fontSize: 24, bold: true, color: "white" },
                { text: doc.subtitle, color: "white" },
            ], margin: [9, 6, 9, 6] }]] }, layout: "noBorders" },
            table(["Client", "Project", "Date", "Version", "Prepared by"],
                [["Not recorded", title, date, String(version), "Not recorded"]], [74, "*", 74, 47, 80]),
            heading("At a glance"),
            ...["What we will build", "Who it is for", "Why it matters", "What we need"].map((label, index) => line(label, doc.overview[index])),
            heading("The problem and the goal"),
            ...["The problem", "Our goal", "How we will measure success"].map((label, index) =>
                line(label, [doc.problem, doc.goal, doc.success][index])),
            heading("What you will get"), ...cards,
            ...(answers.length ? [heading("Saved clarifications"), { text: answers.join("\n") }] : []),
            heading("What is not included", true),
            line("Proposed, for your agreement", doc.excluded),
            line("Later work", doc.later),
            heading("How it will work"), steps,
            heading("Timeline"),
            table(["Phase", "What you will see", "Your approval", "Date"],
                doc.phases.map(([outcome, approval], index) => [phases[index], outcome, approval, "To agree"]),
                [66, "*", "*", 59]),
            heading("Responsibilities"),
            table(["What we will do", "What you will provide"], doc.responsibilities, ["*", "*"]),
            heading("Investment", true),
            ...["Project work", "Payment milestone to agree", "Possible ongoing charges"].map((label, index) => line(label, doc.costs[index])),
            heading("Risks and how we will handle them"),
            table(["What could happen", "How we will handle it"], doc.risks, ["*", "*"]),
            heading("Keeping in touch"),
            ...["Meetings", "Progress updates", "Change requests"].map((label, index) => line(label, doc.contact[index])),
            heading("Next steps"), { ol: doc.actions },
            ...(decisions.length ? [line("Open decisions", decisions.join("\n"))] : []),
            heading("Sign-off"),
            line("Approval pending", "Sign once you agree to the scope. Costs and dates must be confirmed separately."),
            table(["Name", "Signature", "Date"], [["", "", ""]], ["*", "*", 100]),
        ],
    };
}

export async function clientBriefPdf(preview) {
    const [{ default: pdfMake }, { default: fonts }] = await Promise.all([
        import("pdfmake/build/pdfmake.js"), import("pdfmake/build/vfs_fonts.js"),
    ]);
    pdfMake.addVirtualFileSystem(fonts);
    for (const compact of [false, true]) {
        const definition = clientBriefDefinition(preview, compact);
        const footer = definition.footer;
        let pages = 0;
        definition.footer = (page, count) => {
            pages = count;
            return footer(page, count);
        };
        const file = await pdfMake.createPdf(definition).getBlob();
        if (pages === 3) return file;
    }
    throw new Error("This brief does not fit three pages. Shorten repeated details in the saved brief and try again.");
}
