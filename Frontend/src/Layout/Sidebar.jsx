import { Link } from "react-router-dom";

export default function Sidebar() {
    return (
        <div className="col-2 bg-primary text-white p-2 vh-100">
            <div className="row h-25  bg-warning">
                <div className="col">Logo</div>
                <Link to="/">Home</Link>
            </div>
            <div className="row h-50">
                <div className="col bg-secondary">History</div>
            </div>
            <div className="row h-25">
                <div className="col bg-danger">Profile</div>
            </div>
        </div>
    )
}