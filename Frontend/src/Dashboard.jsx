export default function Dashboard() {
    return (
        <>
            <div className="col-10 bg-secondary text-white p-2 vh-100">

                {/* title */}
                <div className="row">
                    <div className="col-12 mt-5 mb-6 text-center">
                        <h1>Dashboard</h1>
                    </div>
                </div>

                <div className="row p-6 content-center">

                    {/* card 1 */}
                    <div className="col-5">
                        <div className="card card-translucent" style={{ width: "100%" }}>
                            <div className="card-body">
                                <h4 className="card-title">ORIGINAL REQUEST</h4>
                                <p className="card-text">
                                    This card has a translucent background with a backdrop blur effect.
                                </p>
                            </div>
                        </div>
                    </div>

                    {/* card 2 */}
                    <div className="col-7">
                        <div className="card card-translucent" style={{ width: "100%" }}>
                            <div className="card-body">
                                <h4 className="card-title">BRIEF READINESS SCORE</h4>
                                <p className="card-text">
                                    This card has a translucent background with a backdrop blur effect.
                                </p>
                            </div>
                        </div>
                    </div>

                </div>
                <div className="row p-6 mt-6 content-center">

                    {/* card 3 */}
                    <div className="col-5">
                        <div className="card card-translucent" style={{ width: "100%" }}>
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
                        <div className="card card-translucent" style={{ width: "100%" }}>
                            <div className="card-body">
                                <h4 className="card-title">EDITABLE PROJECT BRIEF</h4>
                                <p className="card-text">
                                    This card has a translucent background with a backdrop blur effect.
                                </p>
                            </div>
                        </div>
                    </div>

                </div>
                <div className="row p-6 mt-6 content-center">

                    {/* card 5 */}
                    <div className="col-5">
                        <div className="card card-translucent" style={{ width: "100%" }}>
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
                        <div className="card card-translucent" style={{ width: "100%" }}>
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