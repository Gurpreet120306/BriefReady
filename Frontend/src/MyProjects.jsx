import { useEffect, useRef, useState } from "react";
import { Link, useOutletContext, useSearchParams } from "react-router-dom";
import { API_BASE_URL } from "./briefApi";
import "./MyProjects.css";

const updatedDate = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
const filters = [["all", "All projects"], ["draft", "Drafts"], ["final", "Final"]];
const PAGE_SIZE = 12;

function ProjectLink({ project, grid }) {
    const title = project.title || "Untitled project";
    const final = project.status === "final";
    const date = new Date(project.updated_at);
    const hasDate = Boolean(project.updated_at) && !Number.isNaN(date.getTime());

    return (
        <Link className={`library-project${grid ? "" : " library-project-row"}`} to={`/dashboard?id=${encodeURIComponent(project.id)}`}>
            <div className="library-preview" aria-hidden="true">
                <div className="library-paper">
                    <span className="library-paper-icon"><i className="bi bi-file-earmark-text" /></span>
                    {grid && <>
                        <span className="library-paper-title">{title}</span>
                        <span className="library-paper-lines"><span /><span /><span /></span>
                    </>}
                </div>
            </div>
            <div className="library-project-copy">
                <div className="library-project-heading">
                    <h2>{title}</h2>
                    <span className={`library-status${final ? " is-final" : ""}`}>{final ? "Final" : "Draft"}</span>
                </div>
                {hasDate && <p>Updated <time dateTime={project.updated_at}>{updatedDate.format(date)}</time></p>}
            </div>
            <i className="bi bi-arrow-up-right library-project-arrow" aria-hidden="true" />
        </Link>
    );
}

export default function MyProjects() {
    const { removeHistoryEntry, openNewBrief } = useOutletContext();
    const [params, setParams] = useSearchParams();
    const requestedPage = Number(params.get("page") || 1);
    const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
    const [library, setLibrary] = useState({ projects: [], complete: false });
    const [error, setError] = useState(null);
    const [attempt, setAttempt] = useState(0);
    const [query, setQuery] = useState("");
    const [filter, setFilter] = useState("all");
    const [view, setView] = useState("grid");
    const [sort, setSort] = useState("updated");
    const [removing, setRemoving] = useState(false);
    const [removalError, setRemovalError] = useState("");
    const [notice, setNotice] = useState("");
    const removalInFlight = useRef(false);
    const heading = useRef(null);

    useEffect(() => {
        const controller = new AbortController();
        async function load() {
            const projects = new Map();
            try {
                for (let index = 1; ; index++) {
                    const response = await fetch(`${API_BASE_URL}/api/v1/briefs?page=${index}`, {
                        credentials: "include",
                        signal: controller.signal,
                    });
                    if (!response.ok) {
                        const message = response.status === 401 ? "Your session expired. Sign in again." : "Could not load your projects.";
                        if (!controller.signal.aborted) setError({ message, expired: response.status === 401 });
                        return;
                    }
                    const result = await response.json();
                    if (controller.signal.aborted) return;
                    if (!Array.isArray(result.items)) throw new Error("Unexpected project list response");
                    const previousSize = projects.size;
                    for (const project of result.items) projects.set(project.id, project);
                    const complete = !result.has_more || projects.size === previousSize;
                    setLibrary({ projects: [...projects.values()], complete });
                    if (complete) break;
                }
            } catch {
                if (!controller.signal.aborted) setError({ message: "Could not load your projects." });
            }
        }
        load();
        return () => controller.abort();
    }, [attempt]);

    function goToPage(next) {
        setParams((current) => {
            const updated = new URLSearchParams(current);
            if (next === 1) updated.delete("page");
            else updated.set("page", String(next));
            return updated;
        });
    }

    function changeFilter(setValue, value) {
        setValue(value);
        if (page !== 1) goToPage(1);
    }

    async function removeProject(event, project) {
        if (removalInFlight.current || !library.complete) return;
        const title = project.title || "Untitled project";
        if (!window.confirm(`Permanently delete “${title}”? It will be removed from My Projects and History.`)) return;

        const restoreFocus = event.currentTarget.matches(":focus-visible");
        removalInFlight.current = true;
        setRemoving(true);
        setRemovalError("");
        setNotice("");
        try {
            const response = await fetch(`${API_BASE_URL}/api/v1/briefs/${encodeURIComponent(project.id)}`, {
                method: "DELETE",
                credentials: "include",
            });
            if (!response.ok && response.status !== 404) {
                const message = response.status === 401 ? "Your session expired. Sign in and try again." : "Could not delete the project. Try again.";
                throw new Error(message);
            }
            setLibrary((current) => ({ ...current, projects: current.projects.filter(({ id }) => id !== project.id) }));
            removeHistoryEntry(project.id);
            setNotice(response.status === 404 ? `“${title}” is no longer available.` : `“${title}” was deleted.`);
            if (restoreFocus) heading.current?.focus({ preventScroll: true });
        } catch (failure) {
            setRemovalError(failure instanceof TypeError ? "Could not connect to BriefReady. Try again." : failure.message);
        } finally {
            removalInFlight.current = false;
            setRemoving(false);
        }
    }

    const search = query.trim().toLowerCase();
    const filtered = library.projects.filter((project) => {
        const status = project.status === "final" ? "final" : "draft";
        return (filter === "all" || filter === status) && (project.title || "").toLowerCase().includes(search);
    });
    filtered.sort((a, b) => sort === "title"
        ? (a.title || "").localeCompare(b.title || "")
        : (Date.parse(b.updated_at) || 0) - (Date.parse(a.updated_at) || 0));
    const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    const currentPage = Math.min(page, pageCount);
    const projects = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
    const grid = view === "grid";

    return (
        <main className="workspace-page projects-library">
            <header className="workspace-page-heading library-header">
                <h1 ref={heading} tabIndex={-1}>My projects</h1>
                <div className="library-header-actions">
                    <label className="library-search">
                        <i className="bi bi-search" aria-hidden="true" />
                        <input aria-label="Search projects" type="search" placeholder="Search projects" value={query} onChange={(event) => changeFilter(setQuery, event.target.value)} />
                    </label>
                    <button type="button" className="library-new" onClick={openNewBrief}><i className="bi bi-plus-lg" aria-hidden="true" />New brief</button>
                </div>
            </header>
            <div className="workspace-toolbar">
                <div className="workspace-index" role="group" aria-label="Project status">
                    {filters.map(([value, label]) => (
                        <button type="button" aria-pressed={filter === value} onClick={() => changeFilter(setFilter, value)} key={value}>{label}</button>
                    ))}
                </div>
            </div>
            <div className="library-view-actions">
                <label className="library-sort">
                    <i className="bi bi-sort-down" aria-hidden="true" />
                    <select aria-label="Sort projects" value={sort} onChange={(event) => changeFilter(setSort, event.target.value)}>
                        <option value="updated">Recently updated</option>
                        <option value="title">Name A–Z</option>
                    </select>
                </label>
                <div className="library-view-picker" role="group" aria-label="Project layout">
                    <button type="button" aria-pressed={grid} aria-label="Grid view" title="Grid view" onClick={() => setView("grid")}><i className="bi bi-grid" aria-hidden="true" /></button>
                    <button type="button" aria-pressed={!grid} aria-label="List view" title="List view" onClick={() => setView("list")}><i className="bi bi-list-ul" aria-hidden="true" /></button>
                </div>
            </div>

            {error && <div className="library-message" role="alert">
                <p>{error.message}</p>
                {error.expired
                    ? <Link to="/login" state={{ returnTo: "/projects" }}>Sign in</Link>
                    : <button type="button" onClick={() => { setError(null); setAttempt((value) => value + 1); }}>Try again</button>}
            </div>}
            {removalError && <p className="library-message" role="alert">{removalError}</p>}
            {notice && <p className="library-notice" role="status">{notice}</p>}
            {projects.length > 0 && (
                <ul className={`library-projects${grid ? " library-grid" : " library-list"}`} aria-label="Your projects">
                    {projects.map((project) => (
                        <li key={project.id}>
                            <ProjectLink project={project} grid={grid} />
                            <button
                                type="button"
                                className="library-project-remove"
                                aria-label={`Delete ${project.title || "Untitled project"}`}
                                title="Delete project"
                                disabled={removing || !library.complete}
                                onClick={(event) => removeProject(event, project)}
                            >
                                <i className="bi bi-x-lg" aria-hidden="true" />
                            </button>
                        </li>
                    ))}
                </ul>
            )}
            {!library.complete && !error && <p className="library-loading" role="status">{library.projects.length ? "Loading more projects…" : "Loading projects…"}</p>}
            {library.complete && !projects.length && (
                <div className="library-empty">
                    <i className="bi bi-folder2-open" aria-hidden="true" />
                    <h2>{library.projects.length ? "No matching projects" : "No projects yet"}</h2>
                    <p>{library.projects.length ? "Try another search or status filter." : "Create a brief to start your first project."}</p>
                    {!library.projects.length && <button type="button" className="library-new" onClick={openNewBrief}>Create a brief</button>}
                </div>
            )}
            {pageCount > 1 && (
                <nav className="library-pagination" aria-label="Project pages">
                    <button type="button" disabled={currentPage === 1} onClick={() => goToPage(currentPage - 1)}>Previous</button>
                    <span>Page {currentPage} of {pageCount}</span>
                    <button type="button" disabled={currentPage === pageCount} onClick={() => goToPage(currentPage + 1)}>Next</button>
                </nav>
            )}
        </main>
    );
}
