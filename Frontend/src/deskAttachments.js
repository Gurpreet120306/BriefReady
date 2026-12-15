import { API_BASE_URL } from "./briefApi";
import { createPdf } from "./projectFileExports";
import { deskRequest } from "./deskApi";
import { generateProjectDocument } from "./projectDocumentContent";

export const MAX_DESK_FILE = 10_000_000;
const prefix = "[Desk attachment] ";

export function readDeskAttachment(text) {
    if (!text.startsWith(prefix)) return null;
    try {
        const value = JSON.parse(text.slice(prefix.length));
        return typeof value.id === "string" && value.id && typeof value.name === "string"
            && typeof value.caption === "string" ? value : null;
    } catch {
        return null;
    }
}

export async function uploadDeskFile(projectId, attachment) {
    let file = attachment;
    const project = encodeURIComponent(projectId);
    if (typeof attachment === "string") {
        const brief = await deskRequest(`briefs/${project}`);
        const preview = generateProjectDocument(attachment, brief, brief.original_request, [], brief.professional_draft);
        const blob = await createPdf(preview);
        file = new File([blob], `${preview.filename}.pdf`, { type: "application/pdf" });
    }
    if (file.size > MAX_DESK_FILE) throw new Error("Attachments must be 10 MB or less.");
    const response = await fetch(`${API_BASE_URL}/api/v1/workspace/${project}/files?name=${encodeURIComponent(file.name)}`, {
        method: "POST", credentials: "include", body: file,
        headers: { "Content-Type": file.type || "application/octet-stream" },
    });
    const result = await response.json().catch(() => null);
    const id = result?.file?.id ?? result?.file_id ?? result?.id ?? result?.fid;
    if (!response.ok || id == null || !String(id).trim()) throw new Error(
        typeof result?.detail === "string" ? result.detail : "Could not upload the attachment."
    );
    return { id: String(id), name: file.name };
}

export async function downloadDeskFile(projectId, attachment) {
    const response = await fetch(`${API_BASE_URL}/api/v1/workspace/${encodeURIComponent(projectId)}/files/${encodeURIComponent(attachment.id)}`, { credentials: "include" });
    if (!response.ok) throw new Error("Download failed.");
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement("a");
    link.href = url;
    link.download = attachment.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}
