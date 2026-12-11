import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import SiteNav from "./SiteNav";
import "./Site.css";

const API_BASE_URL = import.meta.env.VITE_API_URL ||
    (import.meta.env.DEV ? "http://localhost:8000" : "");
const EXAMPLE_REQUEST = "Build a modern e-commerce website with payment integration. I need it ASAP.";

export default function GenerateBrief() {
    const navigate = useNavigate();
    const [projectRequest, setProjectRequest] = useState("");
    const [pending, setPending] = useState(false);
    const [error, setError] = useState("");
    const [images, setImages] = useState([]);
    const imageUrls = useRef(new Set());
    const imageInputRef = useRef(null);
    const uploadMenuRef = useRef(null);
    const [uploadMenuOpen, setUploadMenuOpen] = useState(false);

    useEffect(() => () => {
        imageUrls.current.forEach((url) => URL.revokeObjectURL(url));
        imageUrls.current.clear();
    }, []);

    useEffect(() => {
        if (!uploadMenuOpen) return undefined;
        function closeMenu(event) {
            if (event.type === "keydown" && event.key === "Escape") setUploadMenuOpen(false);
            if (event.type === "pointerdown" && !uploadMenuRef.current?.contains(event.target)) setUploadMenuOpen(false);
        }
        document.addEventListener("pointerdown", closeMenu);
        document.addEventListener("keydown", closeMenu);
        return () => {
            document.removeEventListener("pointerdown", closeMenu);
            document.removeEventListener("keydown", closeMenu);
        };
    }, [uploadMenuOpen]);

    function addImages(event) {
        const selected = Array.from(event.target.files || []);
        event.target.value = "";
        if (!selected.length) return;
        const available = 6 - images.length;
        const accepted = [];
        const rejected = [];
        selected.slice(0, Math.max(available, 0)).forEach((file) => {
            if (!file.type.startsWith("image/")) rejected.push(`${file.name} is not an image.`);
            else if (file.size > 8 * 1024 * 1024) rejected.push(`${file.name} is larger than 8 MB.`);
            else {
                const previewUrl = URL.createObjectURL(file);
                imageUrls.current.add(previewUrl);
                accepted.push({ id: `${file.name}-${file.lastModified}-${Math.random()}`, name: file.name, previewUrl });
            }
        });
        if (selected.length > Math.max(available, 0)) rejected.push("You can attach up to 6 images.");
        if (accepted.length) setImages((current) => [...current, ...accepted]);
        setError(rejected.length ? rejected.join(" ") : "");
    }

    function removeImage(id) {
        const image = images.find((item) => item.id === id);
        if (image) {
            URL.revokeObjectURL(image.previewUrl);
            imageUrls.current.delete(image.previewUrl);
        }
        setImages((current) => current.filter((item) => item.id !== id));
    }

    async function generateBrief(event) {
        event.preventDefault();
        const request = projectRequest.trim();
        if (request.length < 5 || request.length > 20000) {
            setError("Enter a project request between 5 and 20,000 characters.");
            return;
        }
        setPending(true);
        setError("");
        try {
            const response = await fetch(`${API_BASE_URL}/api/v1/briefs/generate`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ project_request: request }),
            });
            const data = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(typeof data.detail === "string" ? data.detail : "The brief could not be generated.");
            navigate(`/dashboard?id=${encodeURIComponent(data.id)}`, { state: { brief: data } });
        } catch (err) {
            setError(err.message || "Could not connect to BriefReady. Check that the API is running, then try again.");
        } finally {
            setPending(false);
        }
    }

    return (
        <div className="site-page create-page">
            <SiteNav />
            <main className="create-main">
                <div className="create-breadcrumb"><Link to="/">Home</Link><i className="bi bi-chevron-right" /><span>Generate a brief</span></div>
                <header className="create-heading"><span className="hero-overline"><i className="bi bi-stars" /> PROJECT INTAKE</span><h1>Let’s make the ask<br /><span>clear and actionable.</span></h1><p>Start with the request you have. BriefReady will help you organize it into a working project brief.</p></header>

                <div className="create-layout">
                    <section className="request-form-card">
                        <div className="form-card-title"><span className="form-card-icon"><i className="bi bi-chat-square-text" /></span><div><h2>What does the project need?</h2><p>Paste a client message or describe the idea in your own words.</p></div></div>
                        <form onSubmit={generateBrief}>
                            <label htmlFor="project-request">Project request</label>
                            <div className="project-request-composer">
                                <textarea id="project-request" name="project_request" value={projectRequest} onChange={(event) => setProjectRequest(event.target.value)} placeholder="For example: Build a modern e-commerce website with payment integration. I need it ASAP." rows={8} minLength={5} maxLength={20000} required />
                                <input ref={imageInputRef} className="image-upload-input" id="project-images" type="file" accept="image/*" multiple onChange={addImages} aria-label="Upload reference images" />
                                <div className="composer-toolbar">
                                    <div className="composer-upload" ref={uploadMenuRef}>
                                        <button className="composer-plus" type="button" aria-label="Add to request" aria-haspopup="menu" aria-expanded={uploadMenuOpen} onClick={() => setUploadMenuOpen((open) => !open)}><i className="bi bi-plus-lg" /></button>
                                        {uploadMenuOpen && <div className="composer-menu" role="menu"><button type="button" role="menuitem" onClick={() => { setUploadMenuOpen(false); imageInputRef.current?.click(); }}><span><i className="bi bi-image" /></span><span><strong>Image from device</strong><small>Add a screenshot, mockup, or visual reference</small></span></button></div>}
                                    </div>
                                    <span className="composer-hint">Add a visual reference</span>
                                    {images.length > 0 && <span className="composer-image-count"><i className="bi bi-paperclip" />{images.length}</span>}
                                </div>
                            </div>
                            <div className="textarea-foot"><button type="button" className="example-fill" onClick={() => { setProjectRequest(EXAMPLE_REQUEST); setError(""); }}><i className="bi bi-magic" />Use an example</button><span>{projectRequest.length.toLocaleString()} / 20,000</span></div>
                            {images.length > 0 && <div className="image-attachments" aria-label="Attached reference images">{images.map((image) => <div className="image-attachment" key={image.id}><img src={image.previewUrl} alt="" /><span title={image.name}>{image.name}</span><button type="button" onClick={() => removeImage(image.id)} aria-label={`Remove ${image.name}`}><i className="bi bi-x-lg" /></button></div>)}</div>}
                            <p className="image-upload-note"><i className="bi bi-info-circle" />Reference images are attached to this draft. Brief generation currently analyzes the written request.</p>
                            {error && <div className="create-error" role="alert"><i className="bi bi-exclamation-circle" />{error}</div>}
                            <div className="form-submit-row"><span><i className="bi bi-lock" /> Your request is used to prepare this brief.</span><button type="submit" className="hero-button hero-button-primary" disabled={pending}>{pending ? <><span className="button-spinner" />Preparing your brief…</> : <><i className="bi bi-stars" />Generate a Brief<i className="bi bi-arrow-right" /></>}</button></div>
                        </form>
                    </section>

                    <aside className="create-side">
                        <div className="side-card side-process"><span className="side-card-kicker">WHAT HAPPENS NEXT</span><h2>Your request becomes a useful first draft.</h2><ol><li><span>1</span><div><strong>We organize the details</strong><small>Requirements and deliverables come into focus.</small></div></li><li><span>2</span><div><strong>We surface open decisions</strong><small>Vague or missing details become questions.</small></div></li><li><span>3</span><div><strong>You review and confirm</strong><small>Nothing is final until your team says so.</small></div></li></ol></div>
                        <div className="side-card side-privacy"><i className="bi bi-shield-check" /><p><strong>People stay in control.</strong><br />AI helps organize your request. Review everything before you share the brief.</p></div>
                        <Link to="/dashboard" className="back-dashboard"><i className="bi bi-folder2-open" />View your example brief<i className="bi bi-arrow-up-right" /></Link>
                    </aside>
                </div>
            </main>
            <footer className="create-footer"><span>© 2026 BriefReady</span><span>AI suggests. You confirm.</span></footer>
        </div>
    );
}
