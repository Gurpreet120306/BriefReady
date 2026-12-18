import { Buffer } from "node:buffer";
import { appendFile } from "node:fs/promises";

const inbox = new URL("./.feedback-inbox.jsonl", import.meta.url);

function respond(response, status, data) {
    response.writeHead(status, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
    });
    response.end(JSON.stringify(data));
}

export async function receiveFeedback(request, response) {
    if (request.method !== "POST") {
        response.setHeader("Allow", "POST");
        return respond(response, 405, { detail: "Use POST to send feedback." });
    }
    if (request.headers["content-type"]?.split(";")[0].trim() !== "application/json") {
        return respond(response, 415, { detail: "Send feedback as JSON." });
    }

    let body;
    try {
        const chunks = [];
        let length = 0;
        for await (const chunk of request) {
            length += chunk.length;
            if (length > 8192) return respond(response, 413, { detail: "The feedback is too long." });
            chunks.push(chunk);
        }
        body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {
        return respond(response, 400, { detail: "The feedback could not be read." });
    }

    const message = typeof body?.message === "string" ? body.message.trim() : "";
    if (!message || message.length > 1000) {
        return respond(response, 422, { detail: "Enter feedback between 1 and 1,000 characters." });
    }

    try {
        await appendFile(inbox, JSON.stringify({ message, receivedAt: new Date().toISOString() }) + "\n", { mode: 0o600 });
        return respond(response, 200, { ok: true });
    } catch {
        return respond(response, 503, { detail: "Feedback couldn’t be saved. Please try again." });
    }
}
