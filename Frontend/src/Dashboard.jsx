import { useEffect, useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";

const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

export default function Dashboard() {
    const location = useLocation();
    const [searchParams] = useSearchParams();

    const initialBrief = location.state?.brief ?? null;
    const briefId = searchParams.get("id") || searchParams.get("briefId") || location.state?.briefId || initialBrief?.id;

    const [brief, setBrief] = useState(initialBrief);
    const [loading, setLoading] = useState(!initialBrief && Boolean(briefId));
    const [error, setError] = useState(null);

    useEffect(() => {
        if (initialBrief || !briefId) return;

        let cancelled = false;
        setLoading(true);
        setError(null);

        fetch(`${API_BASE_URL}/api/v1/briefs/${briefId}`)
            .then(async (res) => {
                if (!res.ok) {
                    const data = await res.json().catch(() => ({}));
                    throw new Error(data.detail || `Request failed (${res.status})`);
                }
                return res.json();
            })
            .then((data) => {
                if (!cancelled) setBrief(data);
            })
            .catch((err) => {
                if (!cancelled) setError(err.message);
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });

        return () => {
            cancelled = true;
        };
    }, [briefId, initialBrief]);

    return (
        <>
            <div className="col-10 bg-secondary text-white p-2 vh-100">

                {/* title */}
                <div className="row">
                    <div className="col-12 mt-5 mb-6 text-center">
                        <h1>Dashboard</h1>
                    </div>
                </div>

                <div className="row p-4 content-center h-25">

                    {/* card 1 */}
                    <div className="col-5">
                        <div className="card card-translucent h-100" style={{ width: "100%" }}>
                            <div className="card-body">
                                <h4 className="card-title">ORIGINAL REQUEST</h4>
                                <p className="card-text">
                                    {loading
                                        ? "Loading..."
                                        : error
                                            ? `Error: ${error}`
                                            : brief?.original_request || "No request loaded yet."}
                                </p>
                            </div>
                        </div>
                    </div>

                    {/* card 2 */}
                    <div className="col-7">
                        <div className="card card-translucent h-100" style={{ width: "100%" }}>
                            <div className="card-body">
                                <h4 className="card-title">BRIEF READINESS SCORE</h4>
                                <p className="card-text">
                                    This card has a translucent background with a backdrop blur effect.
                                </p>
                            </div>
                        </div>
                    </div>

                </div>
                <div className="row p-4 content-center h-25">

                    {/* card 3 */}
                    <div className="col-5">
                        <div className="card card-translucent h-100" style={{ width: "100%" }}>
                            <div className="card-body">
                                <h4 className="card-title">REQUIREMENT SUMMARY</h4>
                                <p className="card-text">
                                    This card has a translucent background with a backdrop blur effect.
                                </p>
                            </div>
                        </div>
                    </div>

                    {/* card 4 */}
                    <div className="col-7">
                        <div className="card card-translucent h-100" style={{ width: "100%" }}>
                            <div className="card-body">
                                <h4 className="card-title">EDITABLE PROJECT BRIEF</h4>
                                <p className="card-text">
                                    This card has a translucent background with a backdrop blur effect.
                                </p>
                            </div>
                        </div>
                    </div>

                </div>
                <div className="row p-4 content-center h-25">

                    {/* card 5 */}
                    <div className="col-5">
                        <div className="card card-translucent h-100" style={{ width: "100%" }}>
                            <div className="card-body">
                                <h4 className="card-title">DELIVERABLES CHECKLIST</h4>
                                <p className="card-text">
                                    This card has a translucent background with a backdrop blur effect.
                                </p>
                            </div>
                        </div>
                    </div>

                    {/* card 6 */}
                    <div className="col-7">
                        <div className="card card-translucent h-100" style={{ width: "100%" }}>
                            <div className="card-body">
                                <h4 className="card-title">PRIORITISED CLARIFICATION QUESTIONS</h4>
                                <p className="card-text">
                                    This card has a translucent background with a backdrop blur effect.
                                </p>
                            </div>
                        </div>
                    </div>

                </div>


            </div>
        </>
    )
} 