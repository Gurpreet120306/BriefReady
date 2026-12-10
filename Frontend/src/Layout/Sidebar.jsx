import { Link } from "react-router-dom";
import "bootstrap-icons/font/bootstrap-icons.css";

export default function Sidebar() {
    return (
        <div
            className="col-2 text-white my-1 p-2 d-flex flex-column border border-3 border-dark rounded-4"
            style={{ height: "98vh" }}
        >
            <div className="row">
                <div className="col p-6 py-3">
                    <img src="./public/logo.png" alt="" className="img-fluid py-2" />
                </div>
                <Link to="/" className="text-white text-decoration-none fs-4 fw-bold text-center border-top border-3 border-dark p-3">Home</Link>
            </div>
            <div className="row h-50">
                <div className="col bg-secondary fs-4 fw-bold text-center border-top border-3 border-dark p-3">History</div>
            </div >
            <div className="row mt-auto">
                <div className="card card-translucent" style={{ width: "100%" }}>
                    <div className="card-body p-2">
                        <div className="row align-items-center px-3">
                            <div className="col-3">
                                <span class="avatar avatar-subtle theme-secondary">JD</span>
                            </div>
                            <div className="col-7">
                                <span className="text-white fw-bold ">John Doe</span>
                            </div>
                            <div className="col-2"><i className="bi bi-box-arrow-right"></i></div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    )
}