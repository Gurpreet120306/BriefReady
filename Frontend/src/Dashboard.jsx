import { closePopup, dialogDismissal, showDialogFrom } from "./popupMotion";
import { makeProjectCode } from "./projectCode";
import { useAuth } from "./authContext";
import { readBriefRevision, saveBriefRevision } from "./briefRevision";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigationType, useOutletContext } from "react-router-dom";
import { captureProjectCard, playProjectCardMotion, rememberProjectCardReturn } from "./projectCardMotion";
import ClarificationQuestions from "./ClarificationQuestions";
import DeliverableBoard from "./DeliverableBoard";
import { DeliverableActions, PriorityBadge, ScopeBadge, WorkflowStatusMenu } from "./DeliverableMenus";
import DeliverablesChecklist from "./DeliverablesChecklist";
import RequestPreview from "./RequestPreview";
import BriefApproval from "./BriefApproval";
import ShareProjectBrief from "./ShareProjectBrief";
import ProjectDocuments from "./ProjectDocuments";
import GuestSignupPrompt from "./GuestSignupPrompt";
import { InvitationDetails } from "./SharedProject";
import RequestChanges from "./RequestChanges";
import { BOARD_STAGES, itemKeys, nextDeveloperStage, normalizedTitle, readBoard, recommendationsFor, remapCards, stageFor } from "./boardState";
import { API_BASE_URL, loadWorkspaceBrief, saveBriefClarifications } from "./briefApi";
import LoadingBook, { BookFlipIcon } from "./LoadingBook";
import { deskRequest } from "./deskApi";
import RequireSession from "./RequireSession";
import { mergeClarifications, questionKey, splitBriefRequest } from "./briefClarifications";
import { briefReadiness, readinessBenchmark } from "./briefReadiness";
import { useBriefId } from "./briefHistory";
import { exampleBriefs } from "./exampleBriefs";
import "./Dashboard.css";
import "./DeliverableBoard.css";

function integrateSuggestions(summary, highlights = new Set()) {
    // Read both newly submitted changes and older saved suggestion blocks.
    const [draft, ...requests] = summary.split(/\r?\n\r?\nRequested changes\r?\n\r?\n/);
    const additions = new Set();
    const remaining = [];
    for (const request of requests) {
        const rest = request.replace(/^Selected improvements:\r?\n((?:• (?:Add|Edit|Remove): [^\n]+(?:\n|$))+)/, (_, list) => {
            const kept = [];
            for (const row of list.trim().split(/\r?\n/)) {
                if (row.startsWith("• Add: ")) additions.add(row.slice(7).trim());
                else kept.push(row);
            }
            return kept.length ? "Selected improvements:\n" + kept.join("\n") + "\n" : "";
        }).trim();
        if (rest) remaining.push(rest);
    }
    if (!additions.size) return summary;

    const booking = /\b(bookings?|reservations?)\b/i.test(draft);
    const phrases = new Map([
        ["payment integration", [booking ? "Guests should be able to pay online when they book." : "Users should be able to make payments online.", /pay|checkout|book|reserv|order/i]],
        ["waitlist functionality", [/workshops?|classes/i.test(draft) ? "Guests should be able to join a waitlist when a class is full." : "Users should be able to join a waitlist when no spots are available.", /capacity|seats?|full|limit|cancel/i]],
        ["calendar integration", [booking ? "Guests should be able to add their bookings to their calendars." : "Users should be able to sync scheduled events with their calendars.", /schedul|calendar|book|event/i]],
        ["sms confirmation", [booking ? "Guests should also receive a text message confirming their booking." : "The system should send confirmations by text message.", /confirm|email|notif/i]],
        ["admin dashboard", [booking ? "A dashboard should let administrators manage bookings." : "Administrators should have a dedicated dashboard.", /admin|manage|staff/i]],
    ]);
    const parts = draft.split(/(\n\s*\n|(?<=[.!?])[ \t]+)/);
    const original = parts.slice();
    for (const title of additions) {
        const key = title.toLowerCase().replace(/[.!?]+$/, "");
        if (!key || parts.join("").toLowerCase().includes(key)) continue;
        const label = /^[A-Z][a-z]/.test(title) ? title[0].toLowerCase() + title.slice(1) : title;
        const [sentence, related] = phrases.get(key) || [
            "The project should include " + label.replace(/[.!?]+$/, "") + ".",
            null,
        ];
        if (parts.join("").includes(sentence)) continue;
        highlights.add(sentence);
        const words = key.match(/\p{L}{4,}/gu) || [];
        let best = 0;
        let score = -1;
        original.forEach((part, i) => {
            if (i % 2 || !part.trim() || /:\s*$/.test(part)) return;
            const matches = words.filter(word => part.toLowerCase().includes(word)).length;
            const rank = matches + (related?.test(part) ? 2 : 0);
            if (rank > score) {
                best = i;
                score = rank;
            }
        });
        parts[best] = parts[best].trimEnd() + (!parts[best] ? "" : /[.!?]$/.test(parts[best].trimEnd()) ? " " : ". ") + sentence;
    }
    return [parts.join(""), ...remaining].join("\n\nRequested changes\n\n");
}

function suggestionTarget(text, title) {
    const at = text.toLowerCase().indexOf(title.toLowerCase());
    if (at >= 0 && !/\p{L}/u.test(text[at + title.length] || "")) return text.slice(at, at + title.length);
    const words = normalizedTitle(title).match(/[\p{L}\d]+/gu) || [];
    const terms = words.filter(w => w.length >= 4 || /^\d+$/.test(w))
        .map(w => w.replace(/(?:ations?|ing|s)$/, ""));
    const clauses = text.split(/(?:,\s*(?:and\s+)?|\s+and\s+|\s+that\s+|(?<=[.!?])\s+|\n+)/);
    let best = "", score = 0;
    for (const clause of clauses) {
        const matches = terms.filter(term => clause.toLowerCase().includes(term)).length;
        if (matches > score) {
            score = matches;
            best = clause.trim();
        }
    }
    return best;
}

function reviseScope(text, selected) {
    const changes = selected.filter(item => item.action !== "Add").map(item => {
        const target = item.target.trim();
        const start = text.indexOf(target);
        if (!target || start < 0 || start !== text.lastIndexOf(target))
            throw new Error("Enter a unique phrase from the brief for “" + item.title + "”.");
        const replacement = item.action === "Edit" ? item.replacement.trim() : "";
        if (item.action === "Edit" && (!replacement || replacement === target))
            throw new Error("Enter new wording for “" + item.title + "”.");
        return { start, end: start + target.length, replacement };
    }).sort((a,b) => b.start - a.start);
    let boundary = text.length;
    for (const { start, end, replacement } of changes) {
        if (end > boundary) throw new Error("Choose separate phrases for each change.");
        boundary = start;
        let left = text.slice(0, start), right = text.slice(end);
        if (!replacement) {
            if (/,\s*$/.test(left) && /^,?\s+and\s+/.test(right)) {
                left = left.replace(/,\s*$/, "");
                right = right.replace(/^,/, "");
            } else if (/^(?:,\s*|\s+and\s+)/.test(right)) {
                right = right.replace(/^(?:,\s*(?:and\s+)?|\s+and\s+)/, "");
            } else if (!left.trim() || /[.!?]\s*$/.test(left)) {
                right = right.replace(/^[.!?]?\s*/, "");
            } else if (!right || /^[.!?]|^\s/.test(right)) {
                left = left.replace(/(?:,\s*and|\s+and|,)?[ \t]*$/, "");
                if (left && right && !/^\s|^[.!?]/.test(right)) right = " " + right;
            }
        }
        text = left + replacement + right;
    }
    return text.trim();
}

function clarificationBullets(revision, questions, prior) {
    if (Array.isArray(revision.answerBullets)) return revision.answerBullets;
    // Older revisions stored pairs separated by blank lines. Keep paragraphs within an answer together.
    const saved = (revision.answersText || "").replace(/\r\n?/g, "\n").replace(/^Clarifications\n\n/, "");
    if (!saved) return [];
    const prompts = [...questions, ...prior].map(item => item.question).filter(Boolean);
    const answers = [];
    for (const block of saved.split("\n\n")) {
        const prompt = prompts.find(q => block.startsWith(q + "\n"));
        if (prompt) answers.push(block.slice(prompt.length + 1));
        else if (!answers.length || /^[^\n]+\?\n/.test(block)) answers.push(block.replace(/^[^\n]+\n/, ""));
        else answers[answers.length - 1] += "\n\n" + block;
    }
    return answers.map(answer => answer.trim()).filter(Boolean);
}

function highlightedBrief(text, highlights) {
    const matches = [...highlights]
        .filter(Boolean)
        .map(sentence => ({ sentence, start: text.indexOf(sentence) }))
        .filter(({ start }) => start >= 0)
        .sort((a, b) => a.start - b.start);
    const result = [];
    let cursor = 0;
    for (const { sentence, start } of matches) {
        if (start < cursor) continue;
        result.push(text.slice(cursor, start));
        result.push(
            <mark key={start} title="Applied suggestion" style={{
                backgroundColor: "rgba(184, 78, 43, 0.09)", color: "inherit", borderRadius: "4px",
                padding: "1px 2px", boxDecorationBreak: "clone", WebkitBoxDecorationBreak: "clone",
            }}>
                <svg width="1em" height="1em" viewBox="0 0 24 24" role="img"
                    aria-label="Applied suggestion" style={{ verticalAlign: "-0.14em", marginRight: "0.2em" }}
                    stroke="var(--red, #962719)" strokeWidth="1.8" strokeLinecap="round" fill="none">
                    <path fill="#f2c9ad" d="M9 17c0-4-4-4-4-9a7 7 0 0 1 14 0c0 5-4 5-4 9Z" />
                    <path d="M9 20h6m-4 3h2M12 17v-6m-2-2 2 2 2-2" />
                </svg>{sentence}
            </mark>
        );
        cursor = start + sentence.length;
    }
    return [...result, text.slice(cursor)];
}

const readinessAreas = [
    { label: "Frontend", pattern: /\b(?:front[ -]?end|ui|ux|pages?|screens?|layouts?|design|website|responsive|components?|forms?|accessibility)\b/i },
    { label: "Backend", pattern: /\b(?:back[ -]?end|servers?|databases?|storage|authentication|authori[sz]ation|api|endpoints?|data model)\b/i },
    { label: "Integration", pattern: /\b(?:integrat\w*|payments?|webhooks?|third[ -]party|single sign[ -]on|sso|oauth)\b/i },
];

function readinessByArea(deliverables) {
    const areas = [...readinessAreas, { label: "Other scope" }]
        .map((area) => ({ ...area, confirmed: 0, total: 0 }));

    for (const item of deliverables) {
        const title = item.title || "";
        // An explicit integration takes precedence over interface or API keywords.
        const area = areas[2].pattern.test(title)
            ? areas[2]
            : areas.find(({ pattern }) => pattern?.test(title)) || areas[3];
        area.total += 1;
        area.confirmed += Number(item.status === "confirmed");
    }

    return areas.filter(({ pattern, total }) => pattern || total);
}

function DecisionGroup({ kind, title, decisions, titleField, detailField, actionFor }) {
    if (!decisions?.length) return null;

    return (
        <section className={`decision-group decision-group-${kind}`}>
            <h3>{title}</h3>
            <ul>{decisions.map((item, index) => (
                <li key={`${item[titleField]}-${index}`}>
                    <strong className="decision-tag">{item[titleField]}</strong>
                    <p>{item[detailField]}</p>
                    {actionFor?.(item)}
                </li>
            ))}</ul>
        </section>
    );
}

const workspacePages = [
    ["brief", "Project brief"],
    ["checklist", "Checklist"],
    ["decisions", "Open decisions"],
];

const briefSections = {
    draft: "project-brief",
    questions: "clarification-questions",
};

function OverviewTile({ name, label, icon, expanded, onToggle, children, panel, accessibleLabel, detail }) {
    const triggerId = `overview-tile-${name}`;
    const panelId = `overview-panel-${name}`;

    return (
        <div className={`dashboard-tile-shell dashboard-${name}-tile${expanded ? " is-expanded" : ""}`}>
            <button
                id={triggerId}
                type="button"
                className="dashboard-tile"
                aria-expanded={expanded}
                aria-controls={panelId}
                aria-label={accessibleLabel}
                onClick={() => onToggle(name)}
            >
                <span className="dashboard-tile-title">
                    <span className="dashboard-tile-icon"><i className={`bi ${icon}`} aria-hidden="true" /></span>
                    <span className="dashboard-tile-heading"><span>{label}</span>{detail && <span className="dashboard-tile-detail">{detail}</span>}</span>
                    <i className="bi bi-chevron-down dashboard-tile-chevron" aria-hidden="true" />
                </span>
                {name === "readiness" && children}
            </button>
            <section id={panelId} className="dashboard-tile-panel" aria-labelledby={triggerId} hidden={!expanded}>
                {panel}
            </section>
        </div>
    );
}

export default function Dashboard() {
    const briefId = useBriefId();
    const { search } = useLocation();
    const { user } = useAuth();
    const { lastProjectId } = useOutletContext();
    const params = new URLSearchParams(search);

    if (briefId) {
        return <RequireSession><BriefWorkspace key={briefId} briefId={briefId} /></RequireSession>;
    }
    if (params.has("example")) {
        const example = exampleBriefs.find(({ slug }) => slug === params.get("example")) ?? exampleBriefs[0];
        return <BriefWorkspace key={example.slug} exampleBrief={example} />;
    }
    if (user && lastProjectId) {
        return <Navigate to={`/dashboard?id=${encodeURIComponent(lastProjectId)}`} replace />;
    }

    return (
        <main className="workspace-page dashboard-page">
            <div className="dash-card workspace-message">
                <h1>Workspace</h1>
                {user === undefined ? <LoadingBook>Checking your session…</LoadingBook> : (
                    <>
                        <p>Start a brief to bring a project into your workspace.</p>
                        <div className="brief-actions"><Link className="button button-primary" to="/dashboard?new=brief">Create brief</Link></div>
                    </>
                )}
            </div>
        </main>
    );
}

function BriefWorkspace({ briefId, exampleBrief = exampleBriefs[0] }) {
    const { user } = useAuth();
    const accountId = user?.id;
    const initialBriefRead = useRef(null);
    const clientChecklist = Boolean(briefId && user?.role === "client");
    const managedChecklist = Boolean(briefId);
    const { recordBrief } = useOutletContext();
    const { pathname, search, hash, state } = useLocation();
    const navigation = useNavigationType();
    const [openingCard] = useState(() => navigation === "PUSH" ? state?.projectCard : null);
    const workspace = useRef(null);
    const workspaceTitle = useRef(null);
    const viewParam = new URLSearchParams(search).get("view");
    const focusedQuestion = new URLSearchParams(search).get("question");
    const view = workspacePages.some(([page]) => page === viewParam) ? viewParam : "brief";
    const sectionFromHash = hash.slice(1);
    const briefSection = Object.values(briefSections).includes(sectionFromHash)
        ? sectionFromHash
        : Object.hasOwn(briefSections, viewParam) ? briefSections[viewParam] : "";
    const scrollTarget = view === "brief" && briefSection ? briefSection : view;
    const previousTarget = useRef("");
    const [brief, setBrief] = useState(null);
    const workspaceReady = !briefId || Boolean(brief);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState(null);
    const [requestNotice, setRequestNotice] = useState("");
    const requestDialog = useRef(null);
    const shareCodeDialog = useRef(null);
    const shareCodePending = useRef(false);
    const [shareCode, setShareCode] = useState({ code: "", pending: false, error: "" });
    const briefEditorDialog = useRef(null);
    const [checklistView, setChecklistView] = useState("list");
    const [adding, setAdding] = useState(false);
    const [newDeliverable, setNewDeliverable] = useState("");
    const [newEvidence, setNewEvidence] = useState("");
    const [editingIndex, setEditingIndex] = useState(-1);
    const [editValue, setEditValue] = useState("");
    const [editEvidence, setEditEvidence] = useState("");
    const [saving, setSaving] = useState(false);
    const saveInFlight = useRef(false);
    const exampleStorageKey = exampleBrief === exampleBriefs[0] ? "example" : `example-${exampleBrief.slug}`;
    const boardKey = `briefready-deliverable-board-${briefId || exampleStorageKey}`;
    const [board, setBoard] = useState(() => readBoard(boardKey));
    const [expandedTile, setExpandedTile] = useState("");
    const [mobileOverview, setMobileOverview] = useState(() => window.matchMedia("(max-width: 700px)").matches);

    useLayoutEffect(() => {
        if (openingCard) window.scrollTo({ top: 0, behavior: "instant" });
    }, [openingCard]);

    useLayoutEffect(() => {
        if (!openingCard || !workspaceReady) return;
        const surface = workspace.current;
        const title = workspaceTitle.current;
        const opened = captureProjectCard(surface, title);
        title?.focus({ preventScroll: true });
        const stop = playProjectCardMotion(openingCard.from, surface, title);
        return () => {
            stop?.();
            const from = captureProjectCard(surface, title) || opened;
            if (from) rememberProjectCardReturn({ ...openingCard, from, id: briefId });
        };
    }, [briefId, openingCard, workspaceReady]);

    useEffect(() => {
        const breakpoint = window.matchMedia("(max-width: 700px)");
        const update = () => setMobileOverview(breakpoint.matches);
        update();
        breakpoint.addEventListener("change", update);
        return () => breakpoint.removeEventListener("change", update);
    }, []);

    const overview = useRef(null);
    const previousTileBounds = useRef(null);
    const overviewAnimations = useRef([]);

    useLayoutEffect(() => {
        const previous = previousTileBounds.current;
        previousTileBounds.current = null;
        if (!previous || !overview.current) return;
        overviewAnimations.current.forEach((animation) => animation.cancel());
        overviewAnimations.current = [];

        const tiles = Array.from(overview.current.children);
        for (const tile of tiles) {
            const start = previous.get(tile);
            const end = tile.getBoundingClientRect();
            if (!start || !end.width || !end.height) continue;
            const x = start.left - end.left;
            const y = start.top - end.top;
            if (Math.abs(x) + Math.abs(y) + Math.abs(start.width - end.width) + Math.abs(start.height - end.height) < 1) continue;

            overviewAnimations.current.push(tile.animate([
                { transformOrigin: "top left", transform: `translate(${x}px, ${y}px) scale(${start.width / end.width}, ${start.height / end.height})` },
                { transformOrigin: "top left", transform: "none" },
            ], { duration: 320, easing: "cubic-bezier(.22, 1, .36, 1)" }));
        }
    }, [expandedTile]);

    useEffect(() => () => overviewAnimations.current.forEach((animation) => animation.cancel()), []);
    const [selectedSuggestions, setSelectedSuggestions] = useState([]);
    const [revisionPending, setRevisionPending] = useState(false);
    const [briefDraft, setBriefDraft] = useState({ title: "", summary: "" });
    const [localRevision, setLocalRevision] = useState(() => readBriefRevision(briefId));

    function updateRevision(changes) {
        setLocalRevision(briefId ? saveBriefRevision(briefId, changes) : { ...localRevision, ...changes });
    }

    useEffect(() => {
        if (!workspaceReady || previousTarget.current === scrollTarget) return;
        const fromTarget = previousTarget.current;
        previousTarget.current = scrollTarget;
        const heading = document.getElementById(scrollTarget);
        if (heading) {
            heading.focus({ preventScroll: true });
            heading.scrollIntoView({ block: "nearest" });
        } else if (fromTarget) {
            window.scrollTo({ top: 0, behavior: "instant" });
        }
    }, [scrollTarget, workspaceReady]);

    function viewTarget(page) {
        const params = new URLSearchParams(search);
        params.delete("question");
        if (briefId && pathname === "/dashboard" && !params.has("id") && !params.has("briefId")) {
            params.set("id", briefId);
        }
        if (page === "brief") params.delete("view");
        else params.set("view", page);
        return { pathname, search: params.toString() };
    }

    function decisionAction(decision) {
        const normalizeTopic = (value) => value?.trim().toLowerCase();
        const question = data.client_questions?.find((row) =>
            (decision.topic && normalizeTopic(row.related_topic) === normalizeTopic(decision.topic))
            || (decision.quote && normalizeTopic(row.question)?.includes(normalizeTopic(decision.quote))));
        const target = viewTarget("brief");
        if (!question) return <Link className="text-link" to={{ ...target, hash: "#project-brief" }}>Open brief editor</Link>;
        const params = new URLSearchParams(target.search);
        params.set("question", question.question);
        return <Link className="text-link" to={{ ...target, search: params.toString(), hash: "#clarification-questions" }}>Open question</Link>;
    }

    useEffect(() => {
        try { localStorage.setItem(boardKey, JSON.stringify(board)); }
        catch { /* Board details remain available in this session. */ }
    }, [boardKey, board]);

    useEffect(() => {
        if (!briefId) return undefined;
        let cancelled = false;
        initialBriefRead.current ??= loadWorkspaceBrief(accountId, briefId);
        initialBriefRead.current
            .then((result) => { if (!cancelled) setBrief(result); })
            .catch((fetchError) => { if (!cancelled) setError(fetchError.message); });
        return () => { cancelled = true; };
    }, [accountId, briefId]);

    useEffect(() => {
        if (!notice) return undefined;
        const timeout = window.setTimeout(() => setNotice(null), 5000);
        return () => window.clearTimeout(timeout);
    }, [notice]);

    const title = brief?.title;
    useEffect(() => {
        if (briefId && title) recordBrief?.(briefId, title);
    }, [briefId, title, recordBrief]);

    const data = brief || exampleBrief;
    const { originalRequest, priorAnswers: requestAnswers, technicalLevel } = splitBriefRequest(localRevision.request ?? data.original_request);
    const savedAnswers = data.clarifications ?? [];
    const priorAnswers = [...requestAnswers, ...savedAnswers.filter(({ question }) =>
        !requestAnswers.some((row) => questionKey(row.question) === questionKey(question)))];
    const storedRequest = splitBriefRequest(data.original_request);
    const exportAnswers = mergeClarifications(storedRequest.priorAnswers, savedAnswers);
    const unsyncedAnswers = mergeClarifications(requestAnswers).filter(({ question }) =>
        data.client_questions?.some((row) => questionKey(row.question) === questionKey(question))
        && !savedAnswers.some((row) => questionKey(row.question) === questionKey(question)));
    const deliverables = data.deliverables || [];
    const areaReadiness = readinessByArea(deliverables);
    const keys = itemKeys(deliverables);
    const boardCards = { ...board.cards };
    for (const [key, stage] of Object.entries(data.delivery_stages ?? {})) {
        boardCards[key] = { ...boardCards[key], stage };
    }
    const deliverableTitles = new Set(deliverables.map(({ title }) => normalizedTitle(title)));
    const recommendations = [...new Map(recommendationsFor(data).map((idea) => [normalizedTitle(idea.title), idea]))]
        .filter(([key]) => !deliverableTitles.has(key) && !board.dismissed.includes(key));
    const scopeItems = [...new Map([
        ...deliverables.map(({ title }) => title),
        ...(data.confirmed_requirements || []).map(({ requirement }) => requirement),
    ].filter((item) => typeof item === "string" && item.trim())
        .map((item) => [normalizedTitle(item), item.trim()])).values()];
    const scopeTitles = new Set(scopeItems.map(normalizedTitle));
    const applied = new Set(localRevision.appliedSuggestions || []);
    const history = priorAnswers.find(item => item.question === "Requested brief changes")?.answer || "";
    for (const row of history.split(/\r?\n/)) {
        if (row.startsWith("• Add: ")) applied.add("Add:" + normalizedTitle(row.slice(7)));
    }
    const available = (action, title) => !applied.has(action + ":" + normalizedTitle(title));
    const newSuggestions = recommendations.filter(([key]) => !scopeTitles.has(key) && available("Add", key)).map(([, { title }]) => title);
    const removable = scopeItems.filter(title => available("Remove", title));
    const editable = removable.filter(title => available("Edit", title));
    const { missingCount, unclearCount } = briefReadiness(data);
    const { score: readiness, components: readinessComponents } = readinessBenchmark(data, priorAnswers, originalRequest);
    const readinessLabel = readiness.toLocaleString();
    const openCount = missingCount + unclearCount;
    const decisionSummary = openCount
        ? `${missingCount} missing · ${unclearCount} unclear`
        : "No open decisions";
    const requestText = originalRequest || "No original request was saved with this brief.";
    const generatedBrief = data.professional_draft?.trim();
    const highlights = new Set(localRevision.suggestionSentences || []);
    // Recover additions saved before this dashboard tracked highlights.
    if (!localRevision.suggestionSentences && localRevision.summary) {
        const blocks = history.split(/\r?\n\r?\n/).filter(block => block.startsWith("Selected improvements:"));
        if (blocks.length) integrateSuggestions([generatedBrief || originalRequest, ...blocks].join("\n\nRequested changes\n\n"), highlights);
    }
    const briefBase = integrateSuggestions(localRevision.summary ?? (generatedBrief || originalRequest), highlights);
    const activeHighlights = [...highlights].filter(sentence => briefBase.includes(sentence));
    const answerBullets = briefId ? mergeClarifications(priorAnswers).map(({ question, answer }) => `${question} — ${answer}`)
        : clarificationBullets(localRevision, data.client_questions || [], priorAnswers);
    const briefBody = [briefBase, answerBullets.map(answer => "• " + answer).join("\n")].filter(Boolean).join("\n\n");
    const briefText = [data.title, briefBody].filter(Boolean).join("\n\n");

    function showNotice(message, kind = "success") {
        setNotice({ message, kind });
    }

    async function persistClarifications(responses) {
        if (saveInFlight.current) throw new Error("Wait for the current save, then try again.");
        saveInFlight.current = true;
        setSaving(true);
        try {
            setBrief(await saveBriefClarifications(data, responses));
        } finally {
            saveInFlight.current = false;
            setSaving(false);
        }
    }

    async function saveLegacyAnswers() {
        try {
            await persistClarifications(unsyncedAnswers);
            showNotice("Answers saved to the project.");
        } catch (failure) { showNotice(failure.message, "error"); }
    }

    async function copyText(text, successMessage, notify = showNotice) {
        try {
            await navigator.clipboard.writeText(text);
            notify(successMessage);
        } catch {
            notify("Clipboard access is unavailable. Select and copy the text instead.", "error");
        }
    }

    function showOriginalRequest(event) {
        setRequestNotice("");
        showDialogFrom(requestDialog.current, event.currentTarget);
    }

    async function createShareCode(event) {
        event.preventDefault();
        if (shareCodePending.current) return;
        const email = new FormData(event.currentTarget).get("email").trim();
        shareCodePending.current = true;
        setShareCode({ code: "", pending: true, error: "" });
        try {
            const { code } = await deskRequest(`workspace/${encodeURIComponent(briefId)}/actions`, {
                method: "POST", body: { action: "invite", version: data.version, invite_email: email || null },
            });
            setShareCode({ code, pending: false, error: "" });
        } catch (failure) {
            setShareCode({ code: "", pending: false, error: failure.message });
        } finally {
            shareCodePending.current = false;
        }
    }

    async function persistDeliverables(nextItems, nextRequirements = data.confirmed_requirements || [], applyBoardChange, removedId) {
        if (saveInFlight.current) return;
        const updatedBrief = { ...data, deliverables: nextItems, confirmed_requirements: nextRequirements };
        if (!clientChecklist) setBrief(updatedBrief);
        if (!briefId || !data.version) return;
        saveInFlight.current = true;
        setSaving(true);
        try {
            const response = await fetch(`${API_BASE_URL}/api/v1/briefs/${briefId}`, {
                method: "PATCH",
                credentials: "include",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    version: data.version, deliverables: nextItems, confirmed_requirements: nextRequirements,
                    removed_deliverable_id: removedId,
                }),
            });
            const result = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(result.detail || "Checklist could not be saved.");
            setBrief(result);
            applyBoardChange?.();
            showNotice("Checklist changes saved.");
        } catch (saveError) {
            showNotice(clientChecklist ? saveError.message : `${saveError.message} Your changes remain on this page.`, "error");
        } finally {
            saveInFlight.current = false;
            setSaving(false);
        }
    }

    function updateBoardCard(key, updates) {
        setBoard((current) => ({
            ...current,
            cards: { ...current.cards, [key]: { ...current.cards[key], ...updates } },
        }));
    }

    function moveDeliverable(index, stage) {
        if (saveInFlight.current) return;
        const item = deliverables[index];
        const key = keys[index];
        if (!item) return;
        const currentStage = stageFor(item, boardCards[key]);
        if (currentStage === stage || (managedChecklist && nextDeveloperStage(currentStage) !== stage)) return;
        if (!BOARD_STAGES.some(([value]) => value === stage)) return;
        if (managedChecklist) {
            if (data.delivery_ids?.[index]) void persistBoardStage(index, stage);
            return;
        }
        const done = stage === "done";
        if (!done) updateBoardCard(key, { stage });
        if (Boolean(item.completed) !== done) {
            const next = deliverables.map((entry, entryIndex) => entryIndex === index ? { ...entry, completed: done } : entry);
            persistDeliverables(next);
        }
    }

    function acceptRecommendation(title) {
        if (saveInFlight.current || deliverableTitles.has(normalizedTitle(title))) return;
        persistDeliverables(
            [...deliverables, { title, status: "needs_clarification", completed: false }],
        );
    }

    function toggleComplete(index) {
        const next = deliverables.map((item, itemIndex) => itemIndex === index ? { ...item, completed: !item.completed } : item);
        persistDeliverables(next);
    }

    function changePriority(index, priority) {
        if (saving || saveInFlight.current) return;
        persistDeliverables(deliverables.map((item, itemIndex) => itemIndex === index
            ? { ...item, priority: priority || undefined } : item));
    }

    function changeScope(index, status) {
        const item = deliverables[index];
        const hasSourceEvidence = item.source_quote && data.original_request?.includes(item.source_quote);
        if (status === "confirmed" && briefId && data.version && !hasSourceEvidence) {
            showNotice("Add an exact phrase from the original request as evidence before confirming this item.", "error");
            return;
        }
        const next = deliverables.map((current, itemIndex) => itemIndex === index ? { ...current, status } : current);
        const nextRequirements = [...(data.confirmed_requirements || [])];
        const requirementIndex = nextRequirements.findIndex((requirement) => requirement.requirement === item.title);
        if (status === "confirmed" && requirementIndex < 0) nextRequirements.push({ requirement: item.title, source_quote: item.source_quote });
        if (status === "confirmed" && requirementIndex >= 0) nextRequirements[requirementIndex] = { requirement: item.title, source_quote: item.source_quote || nextRequirements[requirementIndex].source_quote };
        if (status !== "confirmed" && requirementIndex >= 0) nextRequirements.splice(requirementIndex, 1);
        persistDeliverables(next, nextRequirements);
    }

    function addDeliverable(event) {
        event.preventDefault();
        const title = newDeliverable.trim();
        if (!title || saveInFlight.current) return;
        const quote = newEvidence.trim();
        if (quote && !data.original_request?.includes(quote)) {
            showNotice("Source evidence must be an exact phrase from the original request.", "error");
            return;
        }
        persistDeliverables([...deliverables, { title, status: "needs_clarification", source_quote: quote || undefined, completed: false }]);
        setNewDeliverable("");
        setNewEvidence("");
        setAdding(false);
    }

    function saveDeliverableEdit(index) {
        const title = editValue.trim();
        if (!title || saveInFlight.current) return;
        const previousTitle = deliverables[index].title;
        const quote = editEvidence.trim();
        if (quote && !data.original_request?.includes(quote)) {
            showNotice("Source evidence must be an exact phrase from the original request.", "error");
            return;
        }
        const next = deliverables.map((item, itemIndex) => itemIndex === index ? { ...item, title, source_quote: quote || undefined } : item);
        const nextRequirements = (data.confirmed_requirements || []).map((requirement) => requirement.requirement === previousTitle && deliverables[index].status === "confirmed"
            ? { requirement: title, source_quote: quote || requirement.source_quote }
            : requirement);
        if (previousTitle !== title) {
            setBoard((current) => ({ ...current, cards: remapCards(current.cards, deliverables, next) }));
        }
        persistDeliverables(next, nextRequirements);
        setEditingIndex(-1);
        setEditValue("");
        setEditEvidence("");
    }

    function removeDeliverable(index) {
        if (saveInFlight.current) return;
        const item = deliverables[index];
        if (!window.confirm(`Remove “${item.title}” from the checklist?`)) return;
        const nextRequirements = (data.confirmed_requirements || []).filter((requirement) => requirement.requirement !== item.title);
        const next = deliverables.filter((_, itemIndex) => itemIndex !== index);
        setBoard((current) => ({ ...current, cards: remapCards(current.cards, deliverables, next, index) }));
        persistDeliverables(next, nextRequirements);
        setEditingIndex(-1);
    }

    async function persistBoardStage(index, stage) {
        if (saveInFlight.current || !data.delivery_ids?.[index]) return;
        saveInFlight.current = true;
        setSaving(true);
        try {
            const result = await deskRequest(`workspace/${encodeURIComponent(briefId)}/actions`, {
                method: "POST", body: { action: "progress", target: data.delivery_ids[index], stage, version: data.version },
            });
            setBrief(result.brief);
            showNotice("Progress updated.");
        } catch (failure) {
            showNotice(failure.message, "error");
            if (failure.status === 409) {
                try { setBrief(await deskRequest(`briefs/${encodeURIComponent(briefId)}`)); }
                catch { /* Keep the current brief if refreshing also fails. */ }
            }
        } finally {
            saveInFlight.current = false;
            setSaving(false);
        }
    }

    function toggleSuggestion(action, title) {
        setSelectedSuggestions((current) => {
            const previous = current.find((item) => item.title === title);
            const remaining = current.filter((item) => item.title !== title);
            const target = localRevision.editedPhrases?.[normalizedTitle(title)] || suggestionTarget(briefBase, title);
            return previous?.action === action ? remaining : [...remaining, { action, title, target, replacement: "" }];
        });
    }

    function changePhrase(title, field, value) {
        setSelectedSuggestions(items => items.map(item => item.title === title ? { ...item, [field]: value } : item));
    }

    function focusOverviewTile(tile) {
        requestAnimationFrame(() => {
            const trigger = document.getElementById(`overview-tile-${tile}`);
            trigger?.focus({ preventScroll: true });
            if (!mobileOverview) trigger?.scrollIntoView({ block: "nearest" });
        });
    }

    function toggleOverviewTile(tile) {
        if (overview.current && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
            previousTileBounds.current = new Map(Array.from(overview.current.children, (card) => [card, card.getBoundingClientRect()]));
        }
        setExpandedTile((current) => current === tile ? "" : tile);
        focusOverviewTile(tile);
    }

    function showBriefEditor(event) {
        setBriefDraft({ title: data.title || "", summary: briefBase });
        showDialogFrom(briefEditorDialog.current, event.currentTarget);
    }

    function closeBriefEditor() {
        closePopup(briefEditorDialog.current);
    }

    async function saveBrief(event) {
        event.preventDefault();
        if (saveInFlight.current) return;
        const title = briefDraft.title.trim() || data.title;
        const nextText = briefDraft.summary.trim();
        try { updateRevision({ summary: nextText, suggestionSentences: activeHighlights.filter(sentence => nextText.includes(sentence)) }); }
        catch { showNotice("Could not save the summary in this browser.", "error"); return; }
        setBrief({ ...data, title });
        closeBriefEditor();
        if (briefId && data.version) {
            saveInFlight.current = true;
            setSaving(true);
            try {
                const response = await fetch(`${API_BASE_URL}/api/v1/briefs/${briefId}`, {
                    method: "PATCH",
                    credentials: "include",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ version: data.version, title, professional_draft: nextText }),
                });
                const result = await response.json().catch(() => ({}));
                if (!response.ok) throw new Error(result.detail || "Could not save the brief.");
                setBrief(result);
                showNotice("Brief saved.");
            } catch (saveError) {
                showNotice(`${saveError.message} Your edit remains on this page.`, "error");
            } finally {
                saveInFlight.current = false;
                setSaving(false);
            }
        } else {
            showNotice("Brief updated for this session.");
        }
    }

    if (briefId && !brief) {
        return (
            <main className="workspace-page dashboard-page">
                {error ? <div className="dash-card workspace-message" role="alert">
                    <h1>Couldn’t load this brief</h1>
                    <p>{error} Check the connection and try again.</p>
                    <div className="brief-actions"><button className="button button-primary" type="button" onClick={() => window.location.reload()}>Try again</button><Link className="button button-secondary" to="/dashboard?example=e-commerce">View example</Link></div>
                </div> : <LoadingBook className="workspace-brief-loading">Loading brief…</LoadingBook>}
            </main>
        );
    }

    const addForm = (
        <form className="add-deliverable-form" onSubmit={addDeliverable}>
            <div className="add-fields">
                <label htmlFor="new-deliverable">Deliverable name
                    <input id="new-deliverable" autoFocus value={newDeliverable} onChange={(event) => setNewDeliverable(event.target.value)} placeholder="For example, Product page" />
                </label>
                <label htmlFor="new-evidence">Source phrase
                    <input id="new-evidence" value={newEvidence} onChange={(event) => setNewEvidence(event.target.value)} placeholder="Exact wording from the request" />
                </label>
            </div>
            <div className="brief-actions">
                <button className="button button-primary" type="submit" disabled={!newDeliverable.trim() || saving}>Add item</button>
                <button className="button button-quiet" type="button" onClick={() => { setAdding(false); setNewDeliverable(""); setNewEvidence(""); }}>Cancel</button>
            </div>
        </form>
    );
    const decisionGroups = (
        <>
            <DecisionGroup kind="unclear" title="Unclear wording" decisions={data.unclear_wording} titleField="quote" detailField="reason" actionFor={decisionAction} />
            <DecisionGroup kind="missing" title="Missing details" decisions={data.missing_decisions} titleField="topic" detailField="description" actionFor={decisionAction} />
            {!openCount && <p className="empty-state">No open decisions.</p>}
            {data.agreed_changes?.length > 0 && <section className="dash-card decision-card">
                <h2>Agreed changes</h2>
                <ul>{data.agreed_changes.map(({ category, text }, index) => <li key={index}><strong>{category}</strong> · {text}</li>)}</ul>
            </section>}
        </>
    );

    const checklist = clientChecklist ? (
        <DeliverablesChecklist data={data} briefId={briefId}
            boardState={{ board, setBoard, recommendations, deliverableTitles }}
            saving={saving} readOnly={!data.version} canChangeProgress={false} canManageItems={!user.is_guest} guest={user.is_guest}
            waitsForClientReview saveInFlight={saveInFlight}
            persistDeliverables={persistDeliverables} showNotice={showNotice} />
    ) : (
        <article className={`dash-card checklist-card${checklistView === "board" ? " checklist-board-card" : ""}`}>
            <header className="card-heading">
                <span className="card-icon"><i className="bi bi-list-check" aria-hidden="true" /></span>
                <h2 id="deliverables-checklist">Deliverables checklist</h2>
            </header>
            <div className="checklist-tabs" role="group" aria-label="Checklist views">
                <button type="button" aria-pressed={checklistView === "list"} onClick={() => setChecklistView("list")}>
                    <i className="bi bi-list-check" aria-hidden="true" />List
                </button>
                <button type="button" aria-pressed={checklistView === "board"} onClick={() => setChecklistView("board")}>
                    <i className="bi bi-layout-three-columns" aria-hidden="true" />Board
                </button>
            </div>
            {checklistView === "board" && (
                <>
                    {adding && addForm}
                    <div className="board-top-controls">
                        {!managedChecklist && !adding && <button className="button button-secondary" type="button" onClick={() => setAdding(true)} disabled={saving}>
                            <i className="bi bi-plus-lg" aria-hidden="true" />Add deliverable
                        </button>}
                        <button
                            type="button"
                            className={`button board-optimize${board.optimized ? " is-active" : ""}`}
                            aria-pressed={board.optimized}
                            title="Prioritize confirmed work, then cards closest to completion."
                            onClick={() => setBoard((current) => ({ ...current, optimized: !current.optimized }))}
                        >
                            <i className="bi bi-sort-down" aria-hidden="true" />Optimize board
                        </button>
                        {board.optimized && <span className="board-order-note" role="status">Confirmed work first, then closest to completion.</span>}
                    </div>
                    <DeliverableBoard
                        onPriorityChange={changePriority}
                        items={deliverables}
                        keys={keys}
                        cards={boardCards}
                        optimized={board.optimized}
                        onToggleCard={(key, collapsed) => updateBoardCard(key, { collapsed })}
                        saving={saving}
                        onRemove={managedChecklist ? undefined : removeDeliverable}
                        waitsForClientReview={managedChecklist}
                        canChangeProgress={!managedChecklist || data.delivery_ids?.length === deliverables.length}
                        onMove={moveDeliverable}
                        onSubtasks={(key, subtasks) => updateBoardCard(key, { subtasks })}
                    />
                    <section className="board-recommendations" aria-labelledby="board-recommendations-title">
                        <h3 id="board-recommendations-title"><i className="bi bi-stars" aria-hidden="true" />AI recommendations</h3>
                        {recommendations.length ? <ul>{recommendations.map(([key, idea]) => (
                            <li key={key}>
                                <div className="board-recommendation-copy">
                                    <h4>{idea.title}</h4>
                                    {idea.reason && <p>{idea.reason}</p>}
                                </div>
                                <div className="board-recommendation-actions">
                                    <button type="button" className="button button-secondary" onClick={() => acceptRecommendation(idea.title)} disabled={saving || managedChecklist} aria-label={`Add ${idea.title} to board`}>Add</button>
                                    <button type="button" className="icon-button" onClick={() => setBoard((current) => ({ ...current, dismissed: [...current.dismissed, key] }))} aria-label={`Dismiss recommendation: ${idea.title}`}><i className="bi bi-x-lg" aria-hidden="true" /></button>
                                </div>
                            </li>
                        ))}</ul> : <p className="empty-state">No recommendations to review.</p>}
                    </section>
                </>
            )}
            {checklistView === "list" && <div className="deliverable-checklist-list">
                <div className="deliverables-table-head"><span>Deliverable</span><span>Scope status</span><span>Priority</span><span>Actions</span></div>
                <ul className="deliverables-list">
                    {deliverables.map((item, index) => <li key={`${item.title}-${index}`} className={item.completed ? "is-complete" : ""}>
                        <div className="deliverable-main">{!managedChecklist && <label className="check-control"><input type="checkbox" checked={Boolean(item.completed)} disabled={saving} onChange={() => toggleComplete(index)} aria-label={`Mark ${item.title} ${item.completed ? "not done" : "done"}`} /></label>}
                            {editingIndex === index ? (
                                <form id="deliverable-edit-form" className="deliverable-edit-fields" onSubmit={(event) => {
                                    event.preventDefault();
                                    saveDeliverableEdit(index);
                                }} onKeyDown={(event) => {
                                    if (event.key === "Escape") setEditingIndex(-1);
                                }}>
                                    <input className="deliverable-edit-input" value={editValue} autoFocus
                                        onChange={(event) => setEditValue(event.target.value)} aria-label="Edit deliverable name" />
                                    <input className="deliverable-edit-input evidence-input" value={editEvidence}
                                        onChange={(event) => setEditEvidence(event.target.value)}
                                        placeholder="Exact source phrase (optional)" aria-label="Source evidence from original request" />
                                </form>
                            ) : <div className="deliverable-copy"><span className="deliverable-title">{item.title}</span>{item.source_quote && <small>Source: “{item.source_quote}”</small>}</div>}
                        </div>
                        <div className="deliverable-row-status"><ScopeBadge status={item.status} />
                            {managedChecklist && <WorkflowStatusMenu item={item} stage={stageFor(item, boardCards[keys[index]])}
                                saving={saving || !data.delivery_ids?.[index]} waitsForClientReview onSelect={(stage) => moveDeliverable(index, stage)} />}
                        </div>
                        <PriorityBadge priority={item.priority} showUnset />
                        <div className="deliverable-actions">
                            {editingIndex === index ? <>
                                <button type="submit" form="deliverable-edit-form" className="row-action save-row"
                                    disabled={!editValue.trim() || saving} aria-label="Save deliverable">
                                    <i className="bi bi-check2" aria-hidden="true" />
                                </button>
                                <button type="button" className="row-action"
                                    onClick={() => { setEditingIndex(-1); setEditValue(""); setEditEvidence(""); }} aria-label="Cancel edit">
                                    <i className="bi bi-x-lg" aria-hidden="true" />
                                </button>
                            </> : <DeliverableActions item={item} disabled={saving}
                                onScope={(status) => changeScope(index, status)}
                                onPriority={(priority) => changePriority(index, priority)}
                                onEdit={() => { setEditingIndex(index); setEditValue(item.title); setEditEvidence(item.source_quote || ""); }}
                                onRemove={managedChecklist ? undefined : () => removeDeliverable(index)} />}
                        </div>
                    </li>)}
                    {!deliverables.length && <li className="checklist-empty">No deliverables yet. Add the first item below.</li>}
                </ul>
                {!managedChecklist && (adding ? addForm : (
                    <button className="add-deliverable-button" type="button" onClick={() => setAdding(true)} disabled={saving}><i className="bi bi-plus-lg" aria-hidden="true" />Add deliverable</button>
                ))}
            </div>}
            <div className="checklist-footnote"><i className="bi bi-info-circle" aria-hidden="true" />Suggested items are editable. Confirm scope before sharing with the client.{saving && <span className="saving-label"><BookFlipIcon /> Saving…</span>}</div>
        </article>
    );

    const suggestionTiles = [
        { name: "new-suggestions", action: "Add", label: "New suggestions", icon: "bi-plus-circle", options: newSuggestions, empty: "No new suggestions for this brief." },
        { name: "edit-suggestions", action: "Edit", label: "Edit suggestions", icon: "bi-pencil-square", options: editable, empty: "No scope items to edit." },
        { name: "remove-suggestions", action: "Remove", label: "Remove suggestions", icon: "bi-dash-circle", options: removable, empty: "No scope items to remove." },
    ];
    const suggestionCards = Object.fromEntries(suggestionTiles.map(({ name, action, label, icon, options, empty }) => {
        const selectedCount = selectedSuggestions.filter((item) => item.action === action).length;
        return [name, (
            <OverviewTile key={name} name={name} label={label} icon={icon}
                expanded={expandedTile === name} onToggle={toggleOverviewTile}
                detail={`${options.length} available`}
                panel={(
                    <div className="dash-card dashboard-suggestion-options">
                        {options.length ? options.map((title) => (
                            <button key={title} type="button" disabled={saving || revisionPending}
                                aria-pressed={selectedSuggestions.some((item) => item.action === action && item.title === title)}
                                onClick={() => toggleSuggestion(action, title)}>
                                {title}
                            </button>
                        )) : <p className="empty-state">{empty}</p>}
                    </div>
                )}
            >
                {selectedCount > 0 && <span className="dashboard-suggestion-selection">{selectedCount} selected for review</span>}
            </OverviewTile>
        )];
    }));

    const overviewTiles = {
        ...suggestionCards,
        readiness: (
            <OverviewTile
                key="readiness"
                name="readiness"
                label="Readiness score"
                icon="bi-bar-chart"
                expanded={expandedTile === "readiness"}
                onToggle={toggleOverviewTile}
                accessibleLabel={`Readiness score, ${readinessLabel} benchmark points`}
                detail="Benchmark points"
                panel={(
                    <div className="dash-card dashboard-readiness-panel">
                        <section aria-labelledby="dashboard-readiness-components">
                            <h3 id="dashboard-readiness-components">Benchmark points by component</h3>
                            <p className="dashboard-readiness-explanation">
                                Earn points by confirming scope, resolving decisions, and answering client questions.
                            </p>
                            <dl className="dashboard-readiness-breakdown" aria-labelledby="dashboard-readiness-components">
                                {readinessComponents.map(({ label, points }) => (
                                    <div key={label}><dt>{label}</dt><dd>{points.toLocaleString()}</dd></div>
                                ))}
                            </dl>
                        </section>
                        <section aria-labelledby="dashboard-readiness-areas">
                            <h3 id="dashboard-readiness-areas">Confirmed scope by area</h3>
                            <ul className="dashboard-readiness-areas">
                                {areaReadiness.map(({ label, confirmed, total }) => (
                                    <li key={label}>
                                        <div className="dashboard-readiness-area-label">
                                            <span>{label}</span>
                                            <span>{total ? `${confirmed} of ${total} confirmed` : "No deliverables yet"}</span>
                                        </div>
                                        {total ? (
                                            <progress className="dashboard-readiness-area-bar" value={confirmed} max={total}
                                                aria-label={`${label} scope confirmation`} aria-valuetext={`${confirmed} of ${total} confirmed`} />
                                        ) : <span className="dashboard-readiness-area-bar is-empty" aria-hidden="true" />}
                                    </li>
                                ))}
                            </ul>
                        </section>
                        {openCount > 0 && <section aria-labelledby="dashboard-readiness-gaps">
                            <h3 id="dashboard-readiness-gaps">Readiness gaps</h3>
                            <ul className="dashboard-readiness-gaps">
                                {[...(data.missing_decisions || []), ...(data.unclear_wording || [])].map((gap, index) => (
                                    <li key={index}>{gap.topic ?? gap.quote} · {decisionAction(gap)}</li>
                                ))}
                            </ul>
                        </section>}
                    </div>
                )}
            >
                <strong className="dashboard-readiness-points" aria-hidden="true">{readinessLabel}</strong>
            </OverviewTile>
        ),
    };
    const visibleTiles = [...suggestionTiles.map(({ name }) => name), "readiness"];
    const orderedTiles = expandedTile && !mobileOverview ? [expandedTile, ...visibleTiles.filter((tile) => tile !== expandedTile)] : visibleTiles;

    return (
        <main ref={workspace} className="workspace-page dashboard-page">
            <header className="workspace-page-heading dashboard-heading">
                <h1 ref={workspaceTitle} tabIndex={-1}>{data.title || "Project brief"}</h1>
                {briefId && <div className="dashboard-project-code">
                    <span className="field-label">Project code</span>
                    <span className="dashboard-project-code-actions">
                        <code>{makeProjectCode(briefId)}</code>
                        {user?.is_guest ? <GuestSignupPrompt title="Sign in to share a project code"
                            triggerLabel="Share code" triggerClassName="button button-secondary" autoOpen={false}>
                            Sign in to invite someone to your project.
                        </GuestSignupPrompt> : <button type="button" className="button button-secondary" aria-haspopup="dialog"
                            onClick={(event) => showDialogFrom(shareCodeDialog.current, event.currentTarget)}>Share code</button>}
                    </span>
                    {!user?.is_guest && <dialog ref={shareCodeDialog} className="brief-share-dialog"
                        aria-labelledby="share-code-title" {...dialogDismissal(shareCode.pending)}>
                        <h2 id="share-code-title">Share project by code</h2>
                        {shareCode.code ? <InvitationDetails code={shareCode.code} /> : <form onSubmit={createShareCode}>
                            <p>Create a code for a {user?.role === "developer" ? "client" : "developer"} to join this project.</p>
                            <label>Restrict to an email address (optional)
                                <input name="email" type="email" maxLength={254} disabled={shareCode.pending} />
                            </label>
                            {shareCode.error && <p role="alert">{shareCode.error}</p>}
                            <button type="submit" className="button button-primary" disabled={shareCode.pending}>
                                {shareCode.pending && <BookFlipIcon />}{shareCode.pending ? "Creating…" : "Create invitation code"}
                            </button>
                        </form>}
                        <div className="brief-actions">
                            {shareCode.code && <button type="button" className="button button-secondary"
                                onClick={() => setShareCode({ code: "", pending: false, error: "" })}>Create another code</button>}
                            <button type="button" className="button button-secondary" disabled={shareCode.pending}
                                onClick={() => closePopup(shareCodeDialog.current)}>Close</button>
                        </div>
                    </dialog>}
                </div>}
            </header>

            <div className="workspace-toolbar">
                <nav className="workspace-index" aria-label="Project brief navigation">
                    {workspacePages.map(([page, label]) => (
                        page !== "checklist" && <Link key={page} to={viewTarget(page)} aria-current={view === page ? "page" : undefined}>
                            {label}
                        </Link>
                    ))}
                </nav>
            </div>

            {notice && (
                <div className="dashboard-toast" role={notice.kind === "error" ? "alert" : "status"}>
                    <i className={`bi ${notice.kind === "error" ? "bi-exclamation-circle" : "bi-check-circle"}`} aria-hidden="true" />
                    <span>{notice.message}</span>
                    <button className="icon-button" type="button" onClick={() => setNotice(null)} aria-label="Dismiss notification">
                        <i className="bi bi-x-lg" aria-hidden="true" />
                    </button>
                </div>
            )}

            <section className="workspace-brief-page" hidden={view !== "brief"} aria-label="Project brief workspace">
                <article className="dash-card request-card workspace-text-card" aria-labelledby="request-preview-title"
                    style={selectedSuggestions.some(item => item.action !== "Add") ? { maxBlockSize: "none" } : undefined}>
                    <header className="card-heading request-card-heading">
                        <span className="card-icon"><i className="bi bi-chat-left-text" aria-hidden="true" /></span>
                        <h2 id="request-preview-title">Request</h2>
                        <button className="button button-secondary" type="button" aria-haspopup="dialog" aria-controls="original-request-dialog" onClick={showOriginalRequest}>
                            View full request
                        </button>
                    </header>
                    <RequestPreview request={requestText} />
                    {selectedSuggestions.some(item => item.action !== "Add") && (
                        <div style={{maxHeight:"12rem", overflowY:"auto", flexShrink:0, marginBottom:8}}>
                            {selectedSuggestions.filter(item => item.action !== "Add").map(item => (
                                <fieldset key={item.title} disabled={revisionPending || saving}
                                    style={{border:"1px solid #dfcbb8", borderRadius:10, padding:10, minWidth:0}}>
                                    <legend>{item.action} · {item.title}</legend>
                                    <label>Exact wording to {item.action === "Edit" ? "replace" : "remove"}
                                        <textarea rows={2} style={{display:"block",width:"100%",font:"inherit",boxSizing:"border-box"}}
                                            placeholder="Paste a unique phrase from the editable brief"
                                            value={item.target} onChange={e => changePhrase(item.title,"target",e.target.value)} />
                                    </label>
                                    {item.action === "Edit" && <label>New wording
                                        <textarea rows={2} style={{display:"block",width:"100%",font:"inherit",boxSizing:"border-box"}}
                                            value={item.replacement} onChange={e => changePhrase(item.title,"replacement",e.target.value)} />
                                    </label>}
                                </fieldset>
                            ))}
                        </div>
                    )}
                    <RequestChanges
                        originalRequest={originalRequest}
                        priorAnswers={priorAnswers}
                        technicalLevel={technicalLevel}
                        selected={selectedSuggestions}
                        onToggleSuggestion={toggleSuggestion}
                        onClearSuggestions={() => setSelectedSuggestions([])}
                        pending={revisionPending}
                        setPending={setRevisionPending}
                        disabled={saving}
                        onApply={async (revision, revisedRequest) => {
                            const revised = reviseScope(briefBase, selectedSuggestions);
                            const nextHighlights = new Set(activeHighlights.filter(sentence => revised.includes(sentence)));
                            const completed = new Set(applied);
                            const editedPhrases = { ...localRevision.editedPhrases };
                            const removed = [];
                            for (const item of selectedSuggestions) {
                                const key = normalizedTitle(item.title);
                                completed.add(item.action + ":" + key);
                                if (item.action === "Edit") {
                                    editedPhrases[key] = item.replacement.trim();
                                    nextHighlights.add(editedPhrases[key]);
                                }
                                if (item.action === "Remove") removed.push(item.target.trim());
                            }
                            const extra = selectedSuggestions.length ? revision.split("\n\n").slice(1).join("\n\n") : revision;
                            const additions = selectedSuggestions.filter(item => item.action === "Add").map(item => "• Add: " + item.title);
                            const notes = [additions.length ? "Selected improvements:\n" + additions.join("\n") : "", extra].filter(Boolean).join("\n\n");
                            const summary = notes ? integrateSuggestions(revised + "\n\nRequested changes\n\n" + notes, nextHighlights) : revised;
                            if (briefId) {
                                const response = await fetch(`${API_BASE_URL}/api/v1/briefs/${encodeURIComponent(briefId)}`, {
                                    method: "PATCH", credentials: "include", headers: { "Content-Type": "application/json" },
                                    body: JSON.stringify({ version: data.version, professional_draft: summary }),
                                });
                                const saved = await response.json().catch(() => null);
                                if (!response.ok) throw new Error(typeof saved?.detail === "string" ? saved.detail : "Could not save the revised brief.");
                                setBrief(saved);
                            }
                            updateRevision({ request: revisedRequest, summary, suggestionSentences: [...nextHighlights],
                                appliedSuggestions: [...completed], editedPhrases, removed });
                            showNotice(briefId ? "Changes saved to the project." : "Changes applied to the example brief.");
                        }}
                    />
                </article>

                <dialog id="original-request-dialog" ref={requestDialog} className="project-document-dialog original-request-dialog" aria-labelledby="original-request-title" {...dialogDismissal()}>
                    <header className="card-heading">
                        <h2 id="original-request-title">Original request</h2>
                        <button className="icon-button" type="button" onClick={() => closePopup(requestDialog.current)} aria-label="Close original request">
                            <i className="bi bi-x-lg" aria-hidden="true" />
                        </button>
                    </header>
                    <pre tabIndex={0}>{requestText}</pre>
                    {originalRequest && (
                        <footer className="brief-actions original-request-actions">
                            <button className="button button-secondary" type="button" onClick={() => copyText(originalRequest, "Original request copied.", setRequestNotice)}>
                                <i className="bi bi-copy" aria-hidden="true" />Copy request
                            </button>
                            <span className="original-request-notice" role="status">{requestNotice}</span>
                        </footer>
                    )}
                </dialog>

                <dialog id="brief-editor-dialog" ref={briefEditorDialog} className="project-document-dialog brief-editor-dialog" aria-labelledby="brief-editor-title" {...dialogDismissal()}>
                    <header className="card-heading">
                        <h2 id="brief-editor-title">Edit project brief</h2>
                        <button className="icon-button" type="button" onClick={closeBriefEditor} aria-label="Close brief editor">
                            <i className="bi bi-x-lg" aria-hidden="true" />
                        </button>
                    </header>
                    <form className="brief-editor-form" onSubmit={saveBrief}>
                        <label className="brief-editor-label" htmlFor="brief-title-input">Project title</label>
                        <input id="brief-title-input" className="brief-editor-input" value={briefDraft.title}
                            onChange={(event) => setBriefDraft({ ...briefDraft, title: event.target.value })} />
                        <label className="brief-editor-label" htmlFor="brief-summary-input">Project summary</label>
                        <textarea id="brief-summary-input" className="brief-editor" value={briefDraft.summary} data-enter-newline
                            onChange={(event) => setBriefDraft({ ...briefDraft, summary: event.target.value })} />
                        <footer className="brief-actions">
                            <button className="button button-quiet" type="button" onClick={closeBriefEditor}>Cancel</button>
                            <button className="button button-primary" type="submit" disabled={saving}>Save brief</button>
                        </footer>
                    </form>
                </dialog>

                <article className="dash-card brief-card workspace-text-card" id="brief-review" aria-labelledby="project-brief">
                    <header className="card-heading brief-card-heading">
                        <div>
                            <div className="brief-heading-title">
                                <span className="card-icon"><i className="bi bi-file-earmark-text" aria-hidden="true" /></span>
                                <h2 id="project-brief" tabIndex={-1}>Editable project brief</h2>
                            </div>
                            <p className="brief-readiness-details">
                                {decisionSummary}
                            </p>
                        </div>
                        <button className="icon-button" type="button" aria-label="Copy project brief" onClick={() => copyText(briefText, "Project brief copied.")}>
                            <i className="bi bi-copy" aria-hidden="true" />
                        </button>
                        <button className="icon-button" type="button" aria-label="Edit project brief" aria-haspopup="dialog" aria-controls="brief-editor-dialog" onClick={showBriefEditor}>
                            <i className="bi bi-pencil-square" aria-hidden="true" />
                        </button>
                    </header>
                    <div className="brief-copy workspace-card-scroll" tabIndex={0} role="region" aria-labelledby="project-brief">
                        <h3 className="brief-title">{data.title}</h3>
                        {briefBase && <p className="brief-summary">{highlightedBrief(briefBase, activeHighlights)}</p>}
                        {answerBullets.length > 0 && (
                            <>
                                <h4 className="brief-title" id="brief-clarifications" style={{ margin: "1em 0 0", fontSize: "1.05rem" }}>Clarifications</h4>
                                <ul className="brief-summary" aria-labelledby="brief-clarifications"
    
                                    style={{ listStyle: "disc outside", paddingInlineStart: "1.35em", margin: "0.65em 0 0" }}>
    
                                    {answerBullets.map((answer, index) => (
    
                                        <li key={index} style={{ whiteSpace: "pre-wrap", marginBottom: "0.3em" }}>{answer}</li>
    
                                    ))}
    
                                </ul>
                            </>
                        )}
                        {localRevision.removed?.length > 0 && <div role="status" style={{marginTop:8}}>
                            {localRevision.removed.map(phrase => <div key={phrase} style={{marginBottom:4}}>
                                {highlightedBrief("Removed “" + phrase + "”", ["Removed “" + phrase + "”"])}
                            </div>)}
                            <button type="button" className="button button-secondary" onClick={() => updateRevision({removed:[]})}>Dismiss</button>
                        </div>}
                    </div>
                    <div className="brief-export-dock">
                    {briefId && <BriefApproval projectId={briefId} brief={data} notify={showNotice} />}
                    <ProjectDocuments projectId={briefId} brief={data} originalRequest={storedRequest.originalRequest}
                        answers={exportAnswers} summary={data.professional_draft} />
                    {briefId && <ShareProjectBrief projectId={briefId} brief={data} originalRequest={storedRequest.originalRequest}
                        answers={exportAnswers} summary={data.professional_draft} notify={showNotice} />}
                    </div>
                </article>

                <section ref={overview} className="dashboard-summary" aria-label="Brief overview">
                    {orderedTiles.map((tile) => overviewTiles[tile])}
                </section>

                <div className="dashboard-detail dashboard-questions-full">
                    {briefId && unsyncedAnswers.length > 0 && <button type="button" className="button button-secondary"
                        onClick={saveLegacyAnswers} disabled={saving}>Save answers from this browser to the project</button>}
                    <ClarificationQuestions
                        briefId={briefId}
                        exampleStorageKey={exampleStorageKey}
                        onRevise={async (responses) => {
                            if (briefId) return persistClarifications(responses);
                            const recorded = priorAnswers.filter(({ question }) => question !== "Requested brief changes" && question !== "Current project brief");
                            const pairs = [...recorded, ...responses].filter(item => item.answer.trim());
                            let lines = [];
                            if (pairs.length) {
                                const response = await fetch(API_BASE_URL + "/api/v1/briefs/clarification-instructions", {
                                    method: "POST", credentials: "include",
                                    headers: { "Content-Type": "application/json" },
                                    body: JSON.stringify({ pairs }),
                                });
                                const result = await response.json().catch(() => null);
                                if (!response.ok || !Array.isArray(result?.lines) || result.lines.length !== pairs.length) {
                                    throw new Error(typeof result?.detail === "string" ? result.detail : "Could not format answers. Check your sign-in and restart the updated backend.");
                                }
                                lines = result.lines;
                            }
                            updateRevision({ answerBullets: lines, answersText: "" });
                        }}
                        items={data.client_questions || []}
                        focusedQuestion={focusedQuestion}
                        technicalLevel={technicalLevel}
                        originalRequest={originalRequest}
                        priorAnswers={priorAnswers.filter(({ resolved }) => resolved !== false)}
                    />
                </div>
            </section>

            <section className="dashboard-detail" hidden={view !== "checklist"} aria-labelledby="deliverables-checklist">
                {checklist}
            </section>

            <section className="dashboard-detail" hidden={view !== "decisions"} aria-labelledby="brief-decisions-title">
                <article className="dash-card">
                    <header className="card-heading">
                        <span className="card-icon"><i className="bi bi-exclamation-circle" aria-hidden="true" /></span>
                        <h2 id="brief-decisions-title">Open decisions</h2>
                    </header>
                    <div className="workspace-decisions-content">{decisionGroups}</div>
                </article>
            </section>
        </main>
    );
}
