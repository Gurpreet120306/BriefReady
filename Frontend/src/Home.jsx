import { Link } from "react-router-dom";

export default function Home() {
    return (
        <>
            <div className="container">
                <div className="row mt-6 mb-6 text-center">
                    <h1>Home</h1>
                </div>

                {/* message area */}
                <div className="row">
                    <div className="form-field mx-6">
                        <label htmlFor="fieldTextarea" className="form-label">
                            Message
                        </label>
                        <textarea
                            className="form-control"
                            id="fieldTextarea"
                            rows={3}
                            defaultValue={""}
                        />
                    </div>

                    <Link to="/dashboard">Dashboard</Link>

                </div>
            </div>
        </>
    )
}