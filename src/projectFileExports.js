const EMPTY_LIST = ["None recorded."];

function sectionValues(body) {
    if (Array.isArray(body)) return body.length ? body : EMPTY_LIST;
    return body.split(/\r?\n[ \t]*\r?\n/).map((paragraph) => paragraph.trim()).filter(Boolean);
}

export async function createPdf({ title, label, sections }) {
    const [{ default: pdfMake }, { default: fonts }] = await Promise.all([
        import("pdfmake/build/pdfmake.js"),
        import("pdfmake/build/vfs_fonts.js"),
    ]);
    pdfMake.addVirtualFileSystem(fonts);

    return pdfMake.createPdf({
        info: { title, subject: label },
        pageSize: "LETTER",
        pageMargins: [54, 48, 54, 48],
        defaultStyle: { fontSize: 11, color: "#202020", lineHeight: 1.15 },
        styles: {
            title: { fontSize: 24, bold: true, color: "#000000", margin: [0, 0, 0, 5] },
            subtitle: { fontSize: 11, color: "#4a4a4a", margin: [0, 0, 0, 14] },
            section: { fontSize: 13, bold: true, color: "#000000", margin: [0, 11, 0, 5] },
        },
        content: [
            { text: title, style: "title" },
            { text: label, style: "subtitle" },
            ...sections.flatMap(([heading, body]) => [
                { text: heading, style: "section", headlineLevel: 1 },
                ...(Array.isArray(body)
                    ? [{ ul: sectionValues(body).map((value) => ({ text: value, margin: [0, 0, 0, 3] })) }]
                    : sectionValues(body).map((value) => ({ text: value, margin: [0, 0, 0, 6] }))),
            ]),
        ],
        pageBreakBefore: (node, layout) => node.headlineLevel === 1 && layout.getFollowingNodesOnPage().length === 0,
        footer: (page, count) => ({
            text: `${page} / ${count}`,
            alignment: "right",
            fontSize: 9,
            color: "#555555",
            margin: [54, 14, 54, 0],
        }),
    }).getBlob();
}

export async function createDocx({ title, label, sections }) {
    const { Document, HeadingLevel, Packer, Paragraph, TextRun } = await import("docx");
    const paragraphs = [
        new Paragraph({ text: title, heading: HeadingLevel.TITLE, keepNext: true }),
        new Paragraph({ children: [new TextRun({ text: label, color: "4A4A4A" })], keepNext: true, spacing: { after: 260 } }),
    ];

    for (const [heading, body] of sections) {
        paragraphs.push(new Paragraph({ text: heading, heading: HeadingLevel.HEADING_1, keepNext: true }));
        for (const value of sectionValues(body)) {
            const children = value.split(/\r?\n/).map((line, index) => new TextRun({ text: line, break: index === 0 ? 0 : 1 }));
            paragraphs.push(new Paragraph({
                children,
                ...(Array.isArray(body) ? { bullet: { level: 0 } } : {}),
            }));
        }
    }

    return Packer.toBlob(new Document({
        title,
        subject: label,
        styles: {
            default: {
                document: {
                    run: { font: "Calibri", size: 22, color: "202020" },
                    paragraph: { spacing: { after: 120, line: 276 } },
                },
                title: { run: { font: "Calibri", size: 48, bold: true, color: "000000" }, paragraph: { spacing: { after: 100 } } },
                heading1: { run: { font: "Calibri", size: 26, bold: true, color: "000000" }, paragraph: { spacing: { before: 220, after: 110 } } },
            },
        },
        sections: [{
            properties: {
                page: {
                    size: { width: 12240, height: 15840 },
                    margin: { top: 960, bottom: 960, left: 1080, right: 1080 },
                },
            },
            children: paragraphs,
        }],
    }));
}
