import { useEffect, useRef, useState } from "react";

export default function RequestPreview({ request }) {
    const [expanded, setExpanded] = useState(false);
    const [truncated, setTruncated] = useState(false);
    const [visibleLines, setVisibleLines] = useState(2);
    const container = useRef(null);
    const region = useRef(null);
    const measure = useRef(null);

    useEffect(() => {
        const preview = container.current;
        const scrollArea = region.current;
        const fullText = measure.current;
        const observer = new ResizeObserver(() => {
            const lineHeight = Number.parseFloat(getComputedStyle(fullText).lineHeight);
            setTruncated(fullText.offsetHeight > preview.clientHeight + 1);
            setVisibleLines(Math.max(1, Math.floor((scrollArea.clientHeight + 0.5) / lineHeight)));
        });
        observer.observe(preview);
        observer.observe(scrollArea);
        observer.observe(fullText);
        return () => observer.disconnect();
    }, []);

    return (
        <div className="request-preview" ref={container}>
            <div
                ref={region}
                id="request-preview-content"
                className={`workspace-card-scroll request-preview-scroll${expanded ? "" : " is-collapsed"}`}
                style={{ "--request-preview-lines": visibleLines }}
                tabIndex={expanded ? 0 : undefined}
                role="region"
                aria-labelledby="request-preview-title"
            >
                <p className="workspace-text request-preview-text">{request}</p>
                <p ref={measure} className="workspace-text request-preview-measure" aria-hidden="true">{request}</p>
            </div>
            {(truncated || expanded) && (
                <button
                    type="button"
                    className="request-preview-toggle"
                    aria-expanded={expanded}
                    aria-controls="request-preview-content"
                    onClick={() => {
                        if (expanded) region.current.scrollTop = 0;
                        setExpanded((current) => !current);
                    }}
                >
                    {expanded ? "Show less" : "Show more"}
                </button>
            )}
        </div>
    );
}
