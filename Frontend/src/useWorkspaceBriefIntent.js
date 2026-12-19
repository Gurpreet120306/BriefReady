import { useEffect, useRef } from "react";
import { prepareWorkspaceBrief } from "./briefApi";

export function useWorkspaceBriefIntent(account, id) {
    const hover = useRef(null);
    useEffect(() => () => window.clearTimeout(hover.current), [account, id]);

    function prepare() {
        window.clearTimeout(hover.current);
        prepareWorkspaceBrief(account, id);
    }

    return {
        onPointerEnter(event) {
            if (!account || !id || event.pointerType !== "mouse") return;
            window.clearTimeout(hover.current);
            hover.current = window.setTimeout(prepare, 100);
        },
        onPointerLeave() {
            window.clearTimeout(hover.current);
        },
        onFocus: prepare,
        onPointerDown(event) {
            if (!event.altKey && !event.metaKey && !event.ctrlKey && !event.shiftKey && event.button === 0) prepare();
        },
    };
}
