import LoadingBook, { BookFlipIcon } from "./LoadingBook";
import DeleteButton from "./DeleteButton";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useNavigationType, useOutletContext, useSearchParams } from "react-router-dom";
import { useAuth } from "./authContext";
import { makeProjectCode, projectFromLegacyCode } from "./projectCode";
import { API_BASE_URL } from "./briefApi";
import ProjectPicker from "./ProjectPicker";
import { closePopup, dialogDismissal, showDialogFrom } from "./popupMotion";
import { captureProjectCard, getProjectCardReturn, playProjectCardMotion, rememberProjectCardReturn } from "./projectCardMotion";
import { useWorkspaceBriefIntent } from "./useWorkspaceBriefIntent";
import "./MyProjects.css";

const updatedDate = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
const filters = [["all", "All projects"], ["draft", "Drafts"], ["final", "Final"], ["archived", "Archived"]];
const sortOptions = [{ slug: "updated", title: "Recently updated" }, { slug: "title", title: "Name A–Z" }];
const PAGE_SIZE = 12;

function readProjectIds(key) {
    if (!key) return [];
    try {
        const pins = JSON.parse(localStorage.getItem(key));
        return Array.isArray(pins) ? pins.filter((id) => typeof id === "string") : [];
    } catch {
        return [];
    }
}

function ProjectCard({ project, grid, code, copyCode }) {
    const navigate = useNavigate();
    const { key } = useLocation();
    const { user } = useAuth();
    const briefIntent = useWorkspaceBriefIntent(user?.id, String(project.id));
    const surface = useRef(null);
    const heading = useRef(null);
    const title = project.title || "Untitled project";
    const target = `/dashboard?id=${encodeURIComponent(project.id)}`;
    const final = project.status === "final";
    const date = new Date(project.updated_at);
    const hasDate = Boolean(project.updated_at) && !Number.isNaN(date.getTime());

    function openProject(event) {
        if (!grid || event.defaultPrevented || event.button !== 0
            || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        const from = captureProjectCard(surface.current, heading.current);
        if (!from) return;
        event.preventDefault();
        navigate(target, { state: { projectCard: { from, libraryKey: key, scrollTop: window.scrollY } } });
    }

    return (
        <div ref={surface} className={`library-project${grid ? "" : " library-project-row"}`}>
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
                    <h2 ref={heading}><Link className="library-project-link" to={target} onClick={openProject} {...briefIntent}>{title}</Link></h2>
                    <span className={`library-status${final ? " is-final" : ""}`}>{final ? "Final" : "Draft"}</span>
                </div>
                <div className="library-project-code">
                    <code>{code}</code>
                    <button type="button" className="library-copy-code" title="Copy code"
                        aria-label={`Copy project code for ${title}`} onClick={() => copyCode(code)}>
                        <i className="bi bi-copy" aria-hidden="true" />
                    </button>
                </div>
                {hasDate && <p>Updated <time dateTime={project.updated_at}>{updatedDate.format(date)}</time></p>}
            </div>
            <i className="bi bi-arrow-up-right library-project-arrow" aria-hidden="true" />
        </div>
    );
}

function ProjectSearch({ query, onChange }) {
    const fieldId = useId();
    const trigger = useRef(null);
    const input = useRef(null);
    const [expanded, setExpanded] = useState(false);
    const open = expanded || Boolean(query);

    useEffect(() => {
        if (expanded) input.current?.focus({ preventScroll: true });
    }, [expanded]);

    return <div className="library-search" data-open={open}
        onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setExpanded(false);
        }}>
        <button ref={trigger} type="button" className="library-search-trigger" aria-controls={fieldId}
            aria-expanded={open} aria-label="Search projects" title="Search projects"
            onClick={() => {
                setExpanded(true);
                if (open) input.current?.focus({ preventScroll: true });
            }}>
            <i className="bi bi-search" aria-hidden="true" />
        </button>
        <div id={fieldId} className="library-search-field" inert={!open}>
            <input ref={input} aria-label="Search projects by title or code" type="search"
                placeholder="Search by title or code" value={query}
                onFocus={() => setExpanded(true)}
                onChange={(event) => onChange(event.target.value)}
                onKeyDown={(event) => {
                    if (event.key !== "Escape") return;
                    event.preventDefault();
                    if (query) onChange("");
                    else {
                        setExpanded(false);
                        trigger.current?.focus({ preventScroll: true });
                    }
                }} />
        </div>
    </div>;
}

export default function MyProjects() {
    const { user } = useAuth();
    const account = user?.id ?? user?.email;
    return <ProjectLibrary key={account} pinKey={account == null ? "" : `briefready-project-pins:${account}`}
        archiveKey={account == null ? "" : `briefready-project-archive:${account}`} />;
}

function ProjectLibrary({ pinKey, archiveKey }) {
    const { removeHistoryEntry } = useOutletContext();
    const { key } = useLocation();
    const navigation = useNavigationType();
    const [pinned, setPinned] = useState(() => readProjectIds(pinKey));
    const [archived, setArchived] = useState(() => readProjectIds(archiveKey));
    const [pinnedExpanded, setPinnedExpanded] = useState(true);
    const [animatePinnedSection, setAnimatePinnedSection] = useState(false);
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
    const [projectToRemove, setProjectToRemove] = useState(null);
    const [removalError, setRemovalError] = useState("");
    const [actionError, setActionError] = useState("");
    const [notice, setNotice] = useState("");
    const removalInFlight = useRef(false);
    const removeDialog = useRef(null);
    const removalSucceeded = useRef(false);
    const heading = useRef(null);
    const projectLists = useRef(null);
    const pinMotion = useRef(null);
    const cardAnimations = useRef([]);
    const returnAnimation = useRef(null);

    useLayoutEffect(() => {
        if (navigation !== "POP" || view !== "grid") return;
        const motion = getProjectCardReturn(key);
        if (!motion) return;
        const card = Array.from(projectLists.current.querySelectorAll("[data-project-id]"))
            .find((item) => item.dataset.projectId === motion.id);
        if (!card) return;
        rememberProjectCardReturn(null);
        const heading = card.querySelector("h2");
        window.scrollTo({ top: motion.scrollTop, behavior: "instant" });
        if (card.getBoundingClientRect().top >= window.innerHeight) card.scrollIntoView({ block: "nearest" });
        card.querySelector(".library-project-link")?.focus({ preventScroll: true });
        returnAnimation.current = playProjectCardMotion(motion.from, card.querySelector(".library-project"), heading);
    }, [key, library.projects, navigation, view]);

    useLayoutEffect(() => () => returnAnimation.current?.(), []);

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

    useEffect(() => {
        function updateLists(event) {
            if (event.key === pinKey || event.key === null) setPinned(readProjectIds(pinKey));
            if (event.key === archiveKey || event.key === null) setArchived(readProjectIds(archiveKey));
        }
        window.addEventListener("storage", updateLists);
        return () => window.removeEventListener("storage", updateLists);
    }, [archiveKey, pinKey]);

    useLayoutEffect(() => {
        const motion = pinMotion.current;
        pinMotion.current = null;
        if (!motion || !projectLists.current) return;

        const cards = Array.from(projectLists.current.querySelectorAll("[data-project-id]"));
        if (motion.restoreFocus) {
            const selected = cards.find((card) => card.dataset.projectId === motion.id);
            (selected?.querySelector(".library-project-pin") || heading.current)?.focus({ preventScroll: true });
        }

        cardAnimations.current.forEach((animation) => animation.cancel());
        cardAnimations.current = cards.flatMap((card) => {
            const previous = motion.positions.get(card.dataset.projectId);
            if (!previous) return [];
            const bounds = card.getBoundingClientRect();
            const x = previous.left - bounds.left;
            const y = previous.top - bounds.top;
            const selected = card.dataset.projectId === motion.id;
            const layer = selected ? { zIndex: 1 } : {};

            if (Math.abs(x) < 1 && Math.abs(y) < 1) {
                return selected ? [card.animate(
                    [{ translate: "0 0" }, { translate: "0 -4px" }, { translate: "0 0" }],
                    { duration: 240, easing: "ease-in-out" },
                )] : [];
            }

            return [card.animate(
                [{ translate: `${x}px ${y}px`, ...layer }, { translate: "0 0", ...layer }],
                { duration: 320, easing: "cubic-bezier(.25, .8, .25, 1)" },
            )];
        });
    }, [pinned]);

    function savePins(next) {
        setPinned(next);
        try {
            if (pinKey) localStorage.setItem(pinKey, JSON.stringify(next));
        } catch {
            // Pins are still available while this page is open.
        }
    }

    function togglePinnedSection() {
        cardAnimations.current.forEach((animation) => animation.cancel());
        setAnimatePinnedSection(window.matchMedia("(prefers-reduced-motion: no-preference)").matches);
        setPinnedExpanded((expanded) => !expanded);
    }

    function togglePin(event, project) {
        const id = String(project.id);
        const wasPinned = pins.has(id);
        const positions = new Map();
        if (projectLists.current && window.matchMedia("(prefers-reduced-motion: no-preference)").matches) {
            for (const card of projectLists.current.querySelectorAll("[data-project-id]")) {
                if (!card.closest("[inert]") && card.getClientRects().length) {
                    positions.set(card.dataset.projectId, card.getBoundingClientRect());
                }
            }
        }
        pinMotion.current = { id, positions, restoreFocus: event.currentTarget.matches(":focus-visible") };
        // Card slides use the final section layout, including any automatic expansion.
        setAnimatePinnedSection(false);

        if (wasPinned) {
            const destination = filtered.filter((item) => item === project || !pins.has(String(item.id))).indexOf(project);
            const destinationPage = Math.floor(destination / PAGE_SIZE) + 1;
            if (destination >= 0 && destinationPage !== currentPage) goToPage(destinationPage);
        } else {
            setPinnedExpanded(true);
        }
        savePins(wasPinned ? pinned.filter((pin) => pin !== id) : [...pinned, id]);
        setNotice(`${project.title || "Untitled project"} ${wasPinned ? "unpinned" : "pinned"}.`);
    }

    async function copyProjectCode(code) {
        setActionError("");
        setNotice("");
        try {
            await navigator.clipboard.writeText(code);
            setNotice("Project code copied.");
        } catch {
            setActionError("Could not copy the project code.");
        }
    }

    function saveArchive(next) {
        if (!archiveKey) {
            setActionError("Could not identify your account for the archive.");
            return false;
        }
        try {
            localStorage.setItem(archiveKey, JSON.stringify(next));
        } catch {
            setActionError("Could not update your archive in this browser.");
            return false;
        }
        setArchived(next);
        return true;
    }

    function toggleArchive(event, project) {
        const id = String(project.id);
        const current = readProjectIds(archiveKey);
        const restoring = current.includes(id);
        setActionError("");
        if (!saveArchive(restoring ? current.filter((item) => item !== id) : [...current, id])) return;
        setNotice(`${project.title || "Untitled project"} ${restoring ? "restored" : "archived"}.`);
        if (event.currentTarget.matches(":focus-visible")) heading.current?.focus({ preventScroll: true });
    }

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

    function confirmRemoval(event, project) {
        if (removalInFlight.current || !library.complete) return;
        setProjectToRemove(project);
        setRemovalError("");
        showDialogFrom(removeDialog.current, event.currentTarget);
    }

    async function removeProject(event) {
        event.preventDefault();
        const project = projectToRemove;
        if (!project || removalInFlight.current || !library.complete) return;
        const title = project.title || "Untitled project";

        removalInFlight.current = true;
        setRemoving(true);
        setActionError("");
        setRemovalError("");
        setNotice("");
        try {
            const response = await fetch(`${API_BASE_URL}/api/v1/briefs/${encodeURIComponent(project.id)}`, {
                method: "DELETE",
                credentials: "include",
            });
            if (!response.ok && response.status !== 404) {
                const result = await response.json().catch(() => null);
                const message = response.status === 401 ? "Your session expired. Sign in and try again."
                    : typeof result?.detail === "string" ? result.detail : "Could not delete the project. Try again.";
                throw new Error(message);
            }
            setLibrary((current) => ({ ...current, projects: current.projects.filter(({ id }) => id !== project.id) }));
            removeHistoryEntry(project.id);
            const remainingPins = readProjectIds(pinKey).filter((id) => id !== String(project.id));
            savePins(remainingPins);
            if (archived.includes(String(project.id))) {
                saveArchive(readProjectIds(archiveKey).filter((id) => id !== String(project.id)));
            }
            setNotice(response.status === 404 ? `“${title}” is no longer available.` : `“${title}” was deleted.`);
            removalSucceeded.current = true;
            closePopup(removeDialog.current);
        } catch (failure) {
            setRemovalError(failure instanceof TypeError ? "Could not connect to BriefReady. Try again." : failure.message);
        } finally {
            removalInFlight.current = false;
            setRemoving(false);
        }
    }

    const search = query.trim().toLowerCase();
    const codeSearch = search.replaceAll("-", "");
    const legacyId = projectFromLegacyCode(query);
    const archivedIds = new Set(archived);
    const archiveView = filter === "archived";
    const filtered = library.projects.filter((project) => {
        const status = project.status === "final" ? "final" : "draft";
        const matchesFilter = archivedIds.has(String(project.id)) ? archiveView : filter === "all" || filter === status;
        const projectId = String(project.id);
        return matchesFilter && ((project.title || "").toLowerCase().includes(search)
            || legacyId === projectId || (codeSearch && makeProjectCode(projectId).replaceAll("-", "").includes(codeSearch)));
    });
    const pins = new Set(pinned);
    filtered.sort((a, b) => sort === "title"
        ? (a.title || "").localeCompare(b.title || "")
        : (Date.parse(b.updated_at) || 0) - (Date.parse(a.updated_at) || 0));
    const pinnedProjects = archiveView ? [] : filtered.filter(({ id }) => pins.has(String(id)));
    const otherProjects = archiveView ? filtered : filtered.filter(({ id }) => !pins.has(String(id)));
    const pageCount = Math.max(1, Math.ceil(otherProjects.length / PAGE_SIZE));
    const currentPage = Math.min(page, pageCount);
    const projects = otherProjects.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
    const grid = view === "grid";

    function renderProjectList(items, label) {
        return (
            <ul className={`library-projects${grid ? " library-grid" : " library-list"}`} aria-label={label}>
                {items.map((project) => (
                    <li key={project.id} data-project-id={project.id}>
                        <ProjectCard project={project} grid={grid} code={makeProjectCode(String(project.id))} copyCode={copyProjectCode} />
                        {!archiveView && <button type="button" className="library-project-pin"
                            data-pinned={pins.has(String(project.id))}
                            aria-label={`${pins.has(String(project.id)) ? "Unpin" : "Pin"} ${project.title || "Untitled project"}`}
                            title={pins.has(String(project.id)) ? "Unpin project" : "Pin project"}
                            onClick={(event) => togglePin(event, project)}>
                            <i className={`bi bi-pin-angle${pins.has(String(project.id)) ? "-fill" : ""}`} aria-hidden="true" />
                            {pins.has(String(project.id)) && <span>Unpin</span>}
                        </button>}
                        <button type="button" className="library-project-archive"
                            aria-label={`${archiveView ? "Restore" : "Archive"} ${project.title || "Untitled project"}`}
                            title={archiveView ? "Restore project" : "Archive project"}
                            onClick={(event) => toggleArchive(event, project)}>
                            <i className={`bi bi-${archiveView ? "arrow-counterclockwise" : "archive"}`} aria-hidden="true" />
                        </button>
                        <DeleteButton className="library-project-remove"
                            label={`Delete ${project.title || "Untitled project"}`} title="Delete project"
                            aria-haspopup="dialog" disabled={removing || !library.complete}
                            onClick={(event) => confirmRemoval(event, project)} />
                    </li>
                ))}
            </ul>
        );
    }

    return (
        <main className="workspace-page projects-library">
            <header className="workspace-page-heading library-header">
                <h1 ref={heading} tabIndex={-1}>My projects</h1>
                <div className="library-header-actions">
                    <ProjectSearch query={query} onChange={(value) => changeFilter(setQuery, value)} />
                    <Link className="library-new" to="/dashboard?new=brief"><i className="bi bi-plus-lg" aria-hidden="true" />New brief</Link>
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
                <div className="library-sort">
                    <ProjectPicker compact label="Sort projects" icon="sort-down" options={sortOptions} value={sort}
                        onChange={(value) => changeFilter(setSort, value)} />
                </div>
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
            {actionError && <p className="library-message" role="alert">{actionError}</p>}
            {notice && <p className="library-notice" role="status">{notice}</p>}
            <div ref={projectLists} className={`library-project-sections${archiveView ? " library-archive-view" : ""}`}>
                {pinnedProjects.length > 0 && (
                    <section className="library-pinned-section" aria-labelledby="library-pinned-title">
                        <h2 id="library-pinned-title">
                            <button type="button" className="library-pinned-toggle" aria-expanded={pinnedExpanded}
                                aria-controls="library-pinned-content" onClick={togglePinnedSection}>
                                Pinned projects
                                <i className="bi bi-chevron-down" aria-hidden="true" />
                            </button>
                        </h2>
                        <div id="library-pinned-content" className="library-pinned-content"
                            data-expanded={pinnedExpanded} data-animate={animatePinnedSection} inert={!pinnedExpanded}
                            onTransitionEnd={(event) => {
                                if (event.target === event.currentTarget && event.propertyName === "grid-template-rows") {
                                    setAnimatePinnedSection(false);
                                }
                            }}>
                            <div className="library-pinned-viewport">
                                {renderProjectList(pinnedProjects, "Pinned projects")}
                            </div>
                        </div>
                    </section>
                )}
                {projects.length > 0 && renderProjectList(projects, archiveView ? "Archived projects" : pinnedProjects.length ? "Other projects" : "Your projects")}
            </div>
            {!library.complete && !error && <LoadingBook className="library-loading">{library.projects.length ? "Loading more projects…" : "Loading projects…"}</LoadingBook>}
            {library.complete && !filtered.length && (
                <div className="library-empty">
                    <i className="bi bi-folder2-open" aria-hidden="true" />
                    <h2>{archiveView && !search ? "No archived projects" : library.projects.length ? "No matching projects" : "No projects yet"}</h2>
                    <p>{archiveView && !search ? "Archived projects can be restored here." : library.projects.length ? "Try another search or status filter." : "Create a brief to start your first project."}</p>
                    {(search || filter !== "all") && <button className="button button-secondary" type="button" onClick={() => {
                        setQuery("");
                        changeFilter(setFilter, "all");
                    }}>Clear filters</button>}
                    {!archiveView && !library.projects.length && <Link className="library-new" to="/dashboard?new=brief">Create a brief</Link>}
                </div>
            )}
            {pageCount > 1 && (
                <nav className="library-pagination" aria-label="Project pages">
                    <button type="button" disabled={currentPage === 1} onClick={() => goToPage(currentPage - 1)}>Previous</button>
                    <span>Page {currentPage} of {pageCount}</span>
                    <button type="button" disabled={currentPage === pageCount} onClick={() => goToPage(currentPage + 1)}>Next</button>
                </nav>
            )}
            <dialog ref={removeDialog} className="brief-share-dialog library-remove-dialog"
                aria-labelledby="library-remove-title" aria-describedby="library-remove-description"
                {...dialogDismissal(removing)} onClose={() => {
                    setProjectToRemove(null);
                    if (removalSucceeded.current) {
                        removalSucceeded.current = false;
                        heading.current?.focus({ preventScroll: true });
                    }
                }}>
                <h2 id="library-remove-title">Delete project?</h2>
                <p id="library-remove-description">
                    “{projectToRemove?.title || "Untitled project"}” will be permanently removed from My Projects and History.
                </p>
                <form onSubmit={removeProject} aria-busy={removing}>
                    {removalError && <p role="alert">{removalError}</p>}
                    <div className="brief-actions">
                        <button type="button" className="button button-secondary" disabled={removing}
                            onClick={() => closePopup(removeDialog.current)}>Cancel</button>
                        <button type="submit" className="button button-primary" disabled={removing}>
                            {removing && <BookFlipIcon />}{removing ? "Deleting…" : "Delete project"}
                        </button>
                    </div>
                </form>
            </dialog>
        </main>
    );
}
