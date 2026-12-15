import CallingCodeSelect from "./CallingCodeSelect";
import { splitCallingCode } from "./callingCodes";
import { closePopup, dialogDismissal, showDialogFrom } from "./popupMotion";
import { useRef, useState } from "react";
import { deskRequest, readDeskWorkspace } from "./deskApi";
import { uploadDeskFile } from "./deskAttachments";
import { createPdf } from "./projectFileExports";
import { generateProjectDocument } from "./projectDocumentContent";

export default function ShareProjectBrief({ projectId, brief, originalRequest, answers, summary, notify }) {
    const dialog = useRef(null);
    const inFlight = useRef(false);
    const contactRequest = useRef(0);
    const [developers, setDevelopers] = useState([]);
    const [format, setFormat] = useState("brief");
    const [channel, setChannel] = useState("desk");
    const [dialCode, setDialCode] = useState("+91");
    const [contact, setContact] = useState({ email: "", phone: "" });
    const [lookingUp, setLookingUp] = useState(false);
    const [selected, setSelected] = useState("");
    const [pending, setPending] = useState("");
    const [error, setError] = useState("");
    const [uploaded, setUploaded] = useState(null);
    const path = `workspace/${encodeURIComponent(projectId)}`;

    function applyContact(email, phone) {
        const { code, number } = splitCallingCode(phone);
        setDialCode(code);
        setContact({ email, phone: number });
    }

    async function chooseDeveloper(id) {
        const request = ++contactRequest.current;
        const member = developers.find((developer) => (developer.id || developer.email) === id);
        setSelected(id);
        applyContact(member?.email || "", member?.phone || "");
        setError("");
        setLookingUp(Boolean(member?.id));
        if (!member?.id) return;
        try {
            const result = await deskRequest(`account/${encodeURIComponent(member.id)}/profile`);
            const profile = result.profile ?? result;
            if (request === contactRequest.current) applyContact(
                profile.email || member.email || "",
                profile.phone || profile.phone_number || profile.mobile || member.phone || "",
            );
        } catch {
            // The contact field remains editable if the profile is unavailable.
        } finally {
            if (request === contactRequest.current) setLookingUp(false);
        }
    }

    async function open(event) {
        contactRequest.current++;
        applyContact("", "");
        setLookingUp(false);
        setError("");
        setSelected("");
        setDevelopers([]);
        setUploaded(null);
        setPending("loading");
        showDialogFrom(dialog.current, event.currentTarget);
        try {
            const workspace = readDeskWorkspace(await deskRequest(path));
            setDevelopers(workspace.developers.filter((developer) => developer.id || developer.email));
        } catch (error) {
            setError(error.message);
        } finally {
            setPending("");
        }
    }

    const deviceShare = channel === "sms" || channel === "whatsapp";

    async function send(event) {
        event.preventDefault();
        if (channel !== "desk" && (!validContact || lookingUp)) return;
        if (deviceShare) {
            const projectUrl = new URL(`/dashboard/${encodeURIComponent(projectId)}`, window.location.origin);
            const label = format === "srs" ? "SRS project workspace" : "Project brief";
            const body = encodeURIComponent(`${label} · ${brief.title || "Project"}\n${projectUrl.href}`);
            if (channel === "whatsapp") {
                window.open(`https://wa.me/${phone.slice(1)}?text=${body}`, "_blank", "noopener,noreferrer");
            } else {
                window.location.assign(`sms:${phone}?body=${body}`);
            }
            return;
        }
        const recipient = developers.find((developer) => (developer.id || developer.email) === selected);
        if (inFlight.current || (channel === "desk" && !recipient)) return;
        const label = format === "srs" ? "SRS" : "Project brief";
        inFlight.current = true;
        setError("");
        setPending("sending");
        try {
            let attachment = uploaded;
            if (!attachment) {
                const document = generateProjectDocument(format, brief, originalRequest, answers, summary);
                const pdf = await createPdf(document);
                const pdfFile = new File([pdf], `${document.filename}.pdf`, { type: "application/pdf" });
                attachment = await uploadDeskFile(projectId, pdfFile);
                setUploaded(attachment);
            }
            if (channel === "email") {
                const result = await deskRequest(`${path}/email`, {
                    method: "POST", body: { to: address, file_id: attachment.id, subject: `${label} · ${brief.title || "Project"}` },
                });
                closePopup(dialog.current);
                notify(result.simulated ? "Email attachment verified in the local preview. No email was sent." : "PDF submitted for email delivery.");
                return;
            }
            const workspace = readDeskWorkspace(await deskRequest(path));
            const version = Number(workspace.version ?? brief.version);
            if (!Number.isInteger(version) || version < 1) throw new Error("The project version is unavailable. Try again.");
            if (!workspace.developers.some((member) => (member.id || member.email) === selected)) {
                throw new Error("This developer no longer has access to the project.");
            }
            const caption = `For ${recipient.name || recipient.email || "the selected developer"} · ${label}`;
            await deskRequest(`${path}/actions`, {
                method: "POST", body: { action: "comment", version, target: selected,
                    text: `[Desk attachment] ${JSON.stringify({ ...attachment, caption })}` },
            });
            closePopup(dialog.current);
            notify(`${label} shared in project messages.`);
        } catch (error) {
            setError(channel === "email" && [404, 405, 501].includes(error.status) ? "Direct email delivery is unavailable on this server." : error.message);
        } finally {
            inFlight.current = false;
            setPending("");
        }
    }

    const enteredPhone = contact.phone.replace(/[\s().-]/g, "");
    const phone = enteredPhone.startsWith("+") ? enteredPhone : dialCode + enteredPhone;
    const address = contact.email.trim();
    const validContact = channel === "email" ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address) : /^\+[1-9]\d{6,14}$/.test(phone);
    return <>
        <button type="button" className="button button-primary project-export-button" aria-label="Share brief" title="Share brief" onClick={open}>
            <i className="bi bi-send" aria-hidden="true" /><span className="expand-button-label" aria-hidden="true">Share</span>
        </button>
        <dialog ref={dialog} className="brief-share-dialog" aria-labelledby="brief-share-title"
            {...dialogDismissal(Boolean(pending))}>
            <form onSubmit={send}>
                <h2 id="brief-share-title">Share project brief</h2>
                <p>Share a PDF in Desk or by email, or open a message draft with the project link.</p>
                <label>Document
                    <select value={format} disabled={Boolean(pending)} onChange={(event) => {
                        setFormat(event.target.value); setUploaded(null);
                    }}><option value="brief">Project brief</option><option value="srs">SRS</option></select>
                </label>
                <label>Send via
                    <select value={channel} disabled={Boolean(pending)} onChange={(event) => {
                        setChannel(event.target.value);
                    }}><option value="desk">Desk</option><option value="sms">Messages (SMS/MMS)</option><option value="whatsapp">WhatsApp</option><option value="email">Email</option></select>
                </label>
                {pending === "loading" && <p role="status">Loading project developers…</p>}
                {developers.length > 0 && <label>Developer
                    <select value={selected} onChange={(event) => chooseDeveloper(event.target.value)} disabled={Boolean(pending)} required={channel === "desk"}>
                        <option value="">Choose a developer</option>
                        {developers.map(({ id, email, name }) => <option key={id || email} value={id || email}>{name || email || "Developer"}</option>)}
                    </select>
                </label>}
                {channel === "email" && <label>Developer email address
                    <input type="email" disabled={lookingUp || Boolean(pending)} value={contact.email}
                        onChange={(event) => setContact({ ...contact, email: event.target.value })}
                        placeholder={lookingUp ? "Checking developer profile…" : "Enter email address"} required />
                </label>}
                {(channel === "sms" || channel === "whatsapp") && <div className="brief-phone-field">
                    <label htmlFor="brief-recipient-phone">Developer phone number</label>
                    <div className="brief-phone-input">
                        <CallingCodeSelect value={dialCode} disabled={Boolean(pending)} onChange={setDialCode} />
                        <input id="brief-recipient-phone" type="tel" autoComplete="tel" disabled={lookingUp || Boolean(pending)}
                            value={contact.phone} onChange={(event) => setContact({ ...contact, phone: event.target.value })}
                            placeholder={lookingUp ? "Checking profile…" : dialCode ? "Phone number" : "+ Country code and number"} required />
                    </div>
                </div>}
                {channel === "desk" && !developers.length && !pending && !error && <p>Invite a developer to the project first.</p>}
                {error && <p role="alert">{error}</p>}
                <div className="brief-actions">
                    <button type="button" className="button button-secondary" disabled={Boolean(pending)} onClick={() => closePopup(dialog.current)}>Close</button>
                    <button type="submit" className="button button-primary"
                        disabled={Boolean(pending) || (channel === "desk" ? !selected : !validContact || lookingUp)}>
                        {pending === "sending" ? "Sharing…" : "Share brief"}
                    </button>

                </div>
            </form>
        </dialog>
    </>;
}
