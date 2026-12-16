import { useEffect, useState } from "react";
import { normalizedTitle, readBoard, recommendationsFor } from "./boardState";

export default function useDeliverableBoard(projectKey, data) {
    const boardKey = `briefready-deliverable-board-${projectKey}`;
    const [board, setBoard] = useState(() => readBoard(boardKey));
    const deliverables = data?.deliverables || [];

    useEffect(() => {
        try { localStorage.setItem(boardKey, JSON.stringify(board)); }
        catch { /* Board details remain available in this session. */ }
    }, [boardKey, board]);

    const deliverableTitles = new Set(deliverables.map(({ title }) => normalizedTitle(title)));
    const recommendations = [...new Map(recommendationsFor(data ?? {}).map((idea) => [normalizedTitle(idea.title), idea]))]
        .filter(([key]) => !deliverableTitles.has(key) && !board.dismissed.includes(key));

    return { board, setBoard, recommendations, deliverableTitles };
}
