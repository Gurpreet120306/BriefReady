import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";

export default function Home() {
    const navigate = useNavigate();
    const [pending, setPending] = useState(false);
    const [error, setError] = useState("");

    async function generateBrief(event) {
        event.preventDefault();
        const projectRequest = new FormData(event.currentTarget)
            .get("project_request")
            .trim();

        if (projectRequest.length < 5 || projectRequest.length > 20000) {
            setError("Enter a project request between 5 and 20,000 characters.");
            return;
        }

        setPending(true);
        setError("");

        try {
            const response = await fetch(
                "http://localhost:8000/api/v1/briefs/generate",
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ project_request: projectRequest }),
                },
            );

            const data = await response.json();
            if (!response.ok) {
                throw new Error(
                    typeof data.detail === "string"
                        ? data.detail
                        : "The brief could not be generated.",
                );
            }

            navigate(`/dashboard?id=${encodeURIComponent(data.id)}`, {
                state: { brief: data },
            });
        } catch (err) {
            setError(err.message);
        } finally {
            setPending(false);
        }
    }
    return (

        <>
            <div className="container vh-100 d-flex flex-column justify-content-center">
                <div className="row mb-6 text-center">
                    <h1>Home</h1>
                </div>

                {/* message area */}
                <div className="row">
                    <form className="row" onSubmit={generateBrief}>
                        <div className="form-field mx-6">
                            <label htmlFor="fieldTextarea" className="form-label">
                                Message
                            </label>
                            <textarea
                                className="form-control"
                                id="fieldTextarea"
                                name="project_request"
                                rows={3}
                                required
                            />
                            <button
                                type="submit"
                                className="btn btn-primary mt-3"
                                disabled={pending}
                            >
                                {pending ? "Generating…" : "Generate brief"}
                            </button>
                            {error && <p role="alert" className="text-danger mt-2">{error}</p>}
                        </div>
                    </form>
                </div>
            </div>
        </>
    )
}