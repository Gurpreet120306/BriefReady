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

    useEffect(() => {
        const urls = imageUrls.current;
        return () => {
            urls.forEach((url) => URL.revokeObjectURL(url));
            urls.clear();
        };
    }, []);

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
            if (!response.ok || !data.id) throw new Error(typeof data.detail === "string" ? data.detail : "The brief could not be generated. Try again.");
            navigate(`/dashboard?id=${encodeURIComponent(data.id)}`, { state: { brief: data } });
        } catch (err) {
            setError(err instanceof TypeError ? "Could not connect to BriefReady. Check that the API is running, then try again." : err.message);
        } finally {
            setPending(false);
        }
    }

    return (
        <div className="site-page create-page">
            <SiteNav />
            <main className="create-main">
                <header className="create-heading">
                    <div className="page-width">
                        <nav className="create-breadcrumb" aria-label="Breadcrumb"><Link to="/">Home</Link><i className="bi bi-chevron-right" aria-hidden="true" /><span aria-current="page">Project intake</span></nav>
                        <h1>Generate a brief</h1>
                        <p>Paste a client request or describe a project you want to start.</p>
                    </div>
                </header>
                <div className="create-layout page-width">
                    <section className="request-form-card">
                        <form onSubmit={generateBrief} aria-busy={pending}>
                            <label htmlFor="project-request">Project request</label>
                            <p className="request-hint" id="project-request-hint">Include the goal, what needs to be delivered, and any constraints you know.</p>
                            <div className="project-request-composer">
                                <textarea id="project-request" name="project_request" aria-describedby="project-request-hint" value={projectRequest} onChange={(event) => setProjectRequest(event.target.value)} placeholder="Paste or write the request here." rows={8} minLength={5} maxLength={20000} required />
                                <input ref={imageInputRef} className="image-upload-input" id="project-images" type="file" accept="image/*" multiple onChange={addImages} aria-label="Upload reference images" />
                                <div className="composer-toolbar">
                                    <button type="button" className="composer-plus" onClick={() => imageInputRef.current?.click()} aria-describedby="image-upload-note"><i className="bi bi-paperclip" aria-hidden="true" />Add reference images</button>
                                    {images.length > 0 && <span className="composer-image-count"><i className="bi bi-paperclip" aria-hidden="true" />{images.length}</span>}
                                </div>
                            </div>
                            <div className="textarea-foot"><button type="button" className="example-fill" onClick={() => { setProjectRequest(EXAMPLE_REQUEST); setError(""); }}><i className="bi bi-magic" aria-hidden="true" />Use an example</button><span>{projectRequest.length.toLocaleString()} / 20,000</span></div>
                            {images.length > 0 && <div className="image-attachments" aria-label="Attached reference images">{images.map((image) => <div className="image-attachment" key={image.id}><img src={image.previewUrl} alt="" /><span title={image.name}>{image.name}</span><button type="button" onClick={() => removeImage(image.id)} aria-label={`Remove ${image.name}`}><i className="bi bi-x-lg" aria-hidden="true" /></button></div>)}</div>}
                            <p className="image-upload-note" id="image-upload-note"><i className="bi bi-info-circle" aria-hidden="true" />Use up to six images as local references. Brief generation uses the written request.</p>
                            {error && <div className="create-error" role="alert"><i className="bi bi-exclamation-circle" aria-hidden="true" />{error}</div>}
                            <div className="form-submit-row"><span><i className="bi bi-lock" aria-hidden="true" /> Remove sensitive details before submitting.</span><button type="submit" className="hero-button hero-button-primary" disabled={pending}>{pending ? <><span className="button-spinner" aria-hidden="true" />Preparing your brief…</> : <><i className="bi bi-stars" aria-hidden="true" />Generate a brief<i className="bi bi-arrow-right" aria-hidden="true" /></>}</button></div>
                        </form>
                    </section>

                    <aside className="create-side">
                        <section className="paper-note note-unclear side-process" aria-labelledby="intake-next">
                            <h2 id="intake-next">What happens next</h2>
                            <ol>
                                <li><strong>Read the requirements</strong><span>See what the request already confirms.</span></li>
                                <li><strong>Review open decisions</strong><span>Use the suggested questions to fill in gaps.</span></li>
                                <li><strong>Confirm what to deliver</strong><span>Edit the brief before you share it.</span></li>
                            </ol>
                        </section>
                        <Link to="/dashboard" className="back-dashboard"><i className="bi bi-folder2-open" aria-hidden="true" />View the example brief<i className="bi bi-arrow-up-right" aria-hidden="true" /></Link>
                    </aside>
                </div>
            </main>
            <footer className="create-footer page-width"><span>© 2026 BriefReady</span></footer>
        </div>
    );
}
