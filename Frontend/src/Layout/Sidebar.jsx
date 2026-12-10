export default function Sidebar() {
    return (
        <div className="col-2 bg-primary text-white p-2 vh-100">
            <div className="row h-25">
                <div className="col bg-warning">Logo</div>
            </div>
            <div className="row h-75">
                <div className="col bg-secondary">History</div>
            </div>
        </div>
    )
}