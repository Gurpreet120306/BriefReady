import { clientBriefDefinition } from "./clientBriefExport.js";
import { srsDefinition } from "./srsExport.js";

// Translate the document nodes used by the two export templates into native Word elements.
export async function createStructuredDocx(preview) {
    const d = await import("docx");
    const srs = preview.type === "ai-srs";
    const definition = srs ? srsDefinition(preview) : clientBriefDefinition(preview);
    const pageWidth = d.convertMillimetersToTwip(210);
    const margin = d.convertMillimetersToTwip(15);
    const contentWidth = pageWidth - 2 * margin;
    const color = (value) => value === "white" ? "FFFFFF" : value?.replace(/^#/, "");
    const twips = (points) => Math.round((points || 0) * 20);
    const align = (value) => ({ center: d.AlignmentType.CENTER, right: d.AlignmentType.RIGHT })[value];
    const footer = [
        new d.TextRun(srs ? `${preview.code} / ${preview.version}    ` : "Confidential    "),
        new d.TextRun({ children: ["Page ", d.PageNumber.CURRENT, " of ", d.PageNumber.TOTAL_PAGES] }),
    ];

    function runs(value, inherited = {}) {
        if (Array.isArray(value)) return value.flatMap((entry) => runs(entry, inherited));
        const node = typeof value === "object" && value !== null ? value : { text: value };
        const style = { ...inherited, ...node };
        return String(node.text ?? "").split("\n").map((text, index) => new d.TextRun({
            text, break: index ? 1 : undefined, color: color(style.color),
            bold: style.bold, size: style.fontSize ? style.fontSize * 2 : undefined,
        }));
    }

    function paragraph(node, options = {}) {
        const children = runs(node.text, node);
        return new d.Paragraph({
            heading: node.headlineLevel === 1 ? d.HeadingLevel.HEADING_1
                : node.headlineLevel === 2 ? d.HeadingLevel.HEADING_2 : undefined,
            children: node.id ? [new d.Bookmark({ id: node.id, children })]
                : node.linkToDestination ? [new d.InternalHyperlink({ anchor: node.linkToDestination, children })]
                    : children,
            alignment: align(node.alignment), keepNext: Boolean(node.headlineLevel) || options.keepNext,
            pageBreakBefore: node.pageBreak === "before",
            spacing: { before: twips(node.margin?.[1]), after: twips(node.margin?.[3] ?? 5) },
            ...options,
        });
    }

    const borders = Object.fromEntries(["top", "bottom", "left", "right", "insideHorizontal", "insideVertical"]
        .map((side) => [side, { style: d.BorderStyle.NONE }]));

    function table(rows, widths, available, headers = 0, padding = 5) {
        return new d.Table({
            width: { size: available, type: d.WidthType.DXA },
            layout: d.TableLayoutType.FIXED, columnWidths: widths, borders,
            margins: { top: twips(padding), bottom: twips(padding), left: twips(padding), right: twips(padding) },
            rows: rows.map((row, index) => new d.TableRow({
                tableHeader: index < headers, cantSplit: true,
                children: row.map((entry, column) => new d.TableCell({
                    width: { size: widths[column], type: d.WidthType.DXA },
                    shading: entry.fillColor ? { fill: color(entry.fillColor) } : undefined,
                    children: render(entry, Math.max(1, widths[column] - 2 * twips(padding)),
                        { inCell: true, keepNext: index < headers }),
                })),
            })),
        });
    }

    function render(node, available, options = {}) {
        if (node.table) {
            const spec = node.table.widths;
            const fixed = spec.reduce((total, value) => typeof value === "number" ? total + twips(value) : total, 0);
            const flexible = spec.filter((value) => typeof value !== "number").length;
            const scale = fixed >= available ? (available - flexible * 20) / fixed : 1;
            const widths = spec.map((value) => Math.round(typeof value === "number"
                ? twips(value) * scale : (available - fixed * scale) / flexible));
            return [table(node.table.body, widths, available, node.table.headerRows, node.layout === "noBorders" ? 4 : 5)];
        }
        if (node.stack) return node.stack.flatMap((entry) => render(entry, available, options));
        if (node.columns) {
            if (node.columns[0].linkToDestination) return [paragraph(node.columns[0])];
            const fixed = node.columns.reduce((total, column) =>
                typeof column.width === "number" ? total + twips(column.width) : total, 0);
            const flexible = node.columns.filter((column) => typeof column.width !== "number").length;
            const widths = node.columns.map((column) => typeof column.width === "number"
                ? twips(column.width) : Math.floor((available - fixed) / flexible));
            return [table([node.columns], widths, available, 0, 0),
                paragraph({ text: "", fontSize: 2, margin: [0, 0, 0, 5] })];
        }
        if (node.ol) return node.ol.map((text) => paragraph({ text }, {
            numbering: { reference: "next-steps", level: 0 },
        }));
        if (node.canvas) return [paragraph({ text: "↔", alignment: "center", color: "#1D6FB8" })];
        return [paragraph({ ...node, fontSize: node.fontSize ?? (options.inCell ? (srs ? 9 : 10.5) : undefined) },
            { ...(options.inCell ? { spacing: { after: 0 } } : {}), ...(options.keepNext ? { keepNext: true } : {}) })];
    }

    return d.Packer.toBlob(new d.Document({
        title: preview.title,
        subject: preview.label,
        numbering: { config: [{ reference: "next-steps", levels: [{
            level: 0, format: d.LevelFormat.DECIMAL, text: "%1.", alignment: d.AlignmentType.LEFT,
            style: { paragraph: { indent: { left: 300, hanging: 240 } } },
        }] }] },
        styles: { default: { document: {
            run: { font: "Calibri", size: srs ? 20 : 21, color: "1F2933" },
            paragraph: { spacing: { line: srs ? 300 : 312, after: 100 } },
        } } },
        sections: [{
            properties: { page: { size: { width: pageWidth, height: d.convertMillimetersToTwip(297) },
                margin: { left: margin, right: margin, top: margin, bottom: margin, header: 340, footer: 340 } } },
            headers: { default: new d.Header({ children: [paragraph({ text: preview.title, bold: true, fontSize: 9, color: "#0B2545" })] }) },
            footers: { default: new d.Footer({ children: [new d.Paragraph({ children: footer })] }) },
            children: definition.content.flatMap((node) => render(node, contentWidth)),
        }],
    }));
}
