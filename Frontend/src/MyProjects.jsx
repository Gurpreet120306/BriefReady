import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { API_BASE_URL } from "./briefApi";

const updatedDate = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

export default function MyProjects() {
    const [params] = useSearchParams();
    const requestedPage = Number(params.get("page") || 1);
    const page = Number.isSafeInteger(requestedPage) && requestedPage > 0
        ? requestedPage
        : 1;
    return <ProjectList key={page} page={page} />;
}

function ProjectList({ page }) {
    const [result, setResult] = useState(null);
    const [error, setError] = useState("");

    useEffect(() => {
        const controller = new AbortController();

        async function loadProjects() {
            try {
                const response = await fetch(
                    `${API_BASE_URL}/api/v1/briefs?page=${page}`,
                    { credentials: "include", signal: controller.signal },
                );
                if (!response.ok) throw new Error(
                    response.status === 401
                        ? "Your session expired. Sign in again."
                        : "Could not load your projects.",
                );
                const data = await response.json();
                if (!controller.signal.aborted) setResult(data);
            } catch (err) {
                if (!controller.signal.aborted) setError(err.message);
            }
        }

        loadProjects();
        return () => controller.abort();
    }, [page]);

    return (
        <main className="dashboard-page overflow-auto">
            <header className="dashboard-heading">
                <h1>My Projects</h1>
                <Link className="button button-primary" to="/create">New brief</Link>
            </header>
            {error && <p role="alert">{error} <Link to="/login">Sign in</Link></p>}
            {!error && !result && <p role="status">Loading projects…</p>}
            {result && (
                <section className="dash-card" aria-label="Your projects">
                    {result.items.length ? (
                        <ul className="list-unstyled d-grid gap-3 mb-0">
                            {result.items.map((project) => (
                                <li key={project.id}>
                                    <Link to={`/dashboard?id=${encodeURIComponent(project.id)}`}>
                                        {project.title}
                                    </Link>
                                    <small className="d-block">
                                        {project.status === "final" ? "Final" : "Draft"}
                                        {" · Updated "}
                                        <time dateTime={project.updated_at}>
                                            {updatedDate.format(new Date(project.updated_at))}
                                        </time>
                                    </small>
                                </li>
                            ))}
                        </ul>
                    ) : <p>No projects on this page. <Link to="/create">Create a brief</Link>.</p>}
                    {(page > 1 || result.has_more) && (
                        <nav className="d-flex gap-3 mt-3" aria-label="Project pages">
                            {page > 1 && <Link to={`/projects?page=${page - 1}`}>Previous</Link>}
                            {result.has_more && <Link to={`/projects?page=${page + 1}`}>Next</Link>}
                        </nav>
                    )}
                </section>
            )}
        </main>
    );
}
