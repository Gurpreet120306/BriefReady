import { copyBrief, evidence } from "./briefEvidence.js";
import { openWorkspace, saveSection, patchChecklist } from "./workspace";
import { useAuth } from "./authContext";
import { readBriefRevision, saveBriefRevision } from "./briefRevision";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useLocation, useOutletContext } from "react-router-dom";
import ClarificationQuestions from "./ClarificationQuestions";
import DeliverableBoard from "./DeliverableBoard";
import RequestPreview from "./RequestPreview";
import ProjectDocuments from "./ProjectDocuments";
import RequestChanges from "./RequestChanges";
import { applyBriefAdditions, inlineSavedAdditions, removeBriefSuggestion } from "./applyBriefSuggestions";
import { BOARD_STAGES, itemKeys, normalizedTitle, readBoard, recommendationsFor, remapCards, stageFor } from "./boardState";
import { API_BASE_URL, MAX_REQUEST_LENGTH } from "./briefApi";
import RequireSession from "./RequireSession";
import { formatBriefRequest, splitBriefRequest } from "./briefClarifications";
import { useBriefId } from "./briefHistory";
import { exampleBriefs } from "./exampleBriefs";
import { generateFreshSuggestions, MAX_GENERATED_SUGGESTIONS, MIN_READY_SUGGESTIONS } from "./freshSuggestions";
import "./Dashboard.css";
import "./DeliverableBoard.css";

function integrateSuggestions(summary, highlights = new Set(), targets = new Map()) {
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
        if (!key) continue;
        const currentDraft = parts.join("");
        const existing = currentDraft.toLowerCase().indexOf(key);
        if (existing >= 0) {
            targets.set(normalizedTitle(title), currentDraft.slice(existing, existing + key.length));
            continue;
        }
        const label = /^[A-Z][a-z]/.test(title) ? title[0].toLowerCase() + title.slice(1) : title;
        const [sentence, related] = phrases.get(key) || [
            "The project should include " + label.replace(/[.!?]+$/, "") + ".",
            null,
        ];
        targets.set(normalizedTitle(title), sentence);
        if (currentDraft.includes(sentence)) continue;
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
    const escaped = title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return text.match(new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "iu"))?.[0] || "";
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

// Readiness is an editorial checklist, not a prediction of implementation success.
function scoreBrief(summary, data, answers = [], pairs = []) {
    const clean = value => String(value ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
    const words = value => new Set(clean(value).split(" ").filter(w => w.length > 2));
    const uncertain = /\b(tbd|tba|unknown|unsure|undecided|not sure|not decided|pending|maybe|to be (?:confirmed|determined|decided)|no idea|whatever|later on)\b/i;
    const vague = /\b(asap|etc|nice|easy|easily|fast|quickly|user friendly|modern|seamless|intuitive|simple|soon|something|stuff|and so on)\b/i;
    const action = /\b(?:include|implement|offer|provide|permit|configure|integrat|purchas|choose|brows|book|reserv|pay|cancel|send|confirm|allow|prevent|requir|upload|download|view|show|display|select|join|track|manag|creat|edit|add|remov|delet|generat|export|search|filter|notif|register|schedul|log in|sign in|submit|save|share|order|buy|sell|list|receiv|record|validat|calculat|import|sync|limit|block|reject|refund|return|sort|approv|assign|updat|protect|stor|read|writ|connect|integrat|collect|support|accept|offer|provid|enable|build|develop|design|fix|reduc|increas|automat|process|remind|check|access|deliver|publish|use|print|apply|redirect|disabl|hid|chang|mov|open|clos)\w*\b/i;
    const role = /\b(?:users?|guests?|visitors?|buyers?|sellers?|students?|patients?|members?|owners?|staff|admins?|administrators?|managers?|employees?|teams?|customers?|shoppers?|teachers?|drivers?|clients?|operators?|agents?|readers?|subscribers?|parents?|organizers?|designers?|developers?|vendors?|hosts?)\b/i;
    const condition = /\b(when|if|after|before|once|unless|until|only|upon|without|except|during|each|every|per)\b/i;
    const bound = /\b(?:at (?:most|least)|within|under|over|up to|limit(?:ed)? to|maximum|minimum|no more than)\s+\d+|\b\d+(?:[.,]\d+)?\s*(?:seats?|people|guests?|users?|items?|orders?|days?|minutes?|hours?|weeks?|seconds?|ms|mb|gb|files?|times?|places?|characters?|attempts?|products?|entries|pages?|requests?|slots?|tickets?|records?|classes|per)\b|\d+%|\b(?:only one|exactly one|no duplicate|at most one)\b/i;
    const outcome = /\b(?:confirm|email|message|receipt|alert|notif|display|show|deliver|download|export|save|reject|block|prevent|release|error|redirect|return|report|remind|appear|disabl|hide|hidden|visible|record|receiv|denied|sent|success|waitlist)\w*\b/i;
    const invalid = value => uncertain.test(value) || /^(?:ok|test|yes|no|nothing|none|n a|na|idk|fine|any|good|abc|asdf|whatever|\?+)$/.test(clean(value));
    const split = value => value.split(/(?<=[.!?])\s+|[;\n•]+/).map(t=>t.trim()).filter(Boolean);
    // Include every applied revision, excluding UI labels and attachment names.
    const main = split(summary || "").filter(t=>! /^(?:Requested changes|Selected improvements:|Reference file \(.*\):|Clarifications)$/i.test(t))
        .map(t=>t.replace(/^(?:Add|Edit|Remove):\s*/i,""));
    const usableAnswers = answers.filter((line,i)=>{
        if (pairs.length!==answers.length) return !invalid(line);
        const raw=pairs[i]?.answer?.trim() || "";
        return raw && !uncertain.test(raw) && (!invalid(raw) || /^(yes|no)$/i.test(raw));
    });
    const lines = [...new Map([...main,...usableAnswers.flatMap(split)].map(t=>[clean(t),t])).values()];
    const concrete = lines.filter(t=>!invalid(t) && !t.endsWith("?") && words(t).size>=2);
    const usable = concrete.some(t=>
        (action.test(t) || /\b(?:website|app|dashboard|platform|service|portal|system|tool|form|site)\b/i.test(t)));
    const text = concrete.join(" ");
    const allText = clean(lines.join(" "));
    const checks = [];
    if(!usable) return {total:0,label:"Needs detail",checks:[{label:"Starting point",earned:0,note:"Describe who needs the project and what they should be able to do."}],unresolved:0,unclear:0};
    function row(label, points, note) {
        checks.push({label, earned:points, note});
    }
    const actors = role.test(text.replace(/the client (?:wants|needs|requires|runs)/gi,"")) || /\bfor (?:a |an |the )?[a-z]{3,}s\b/i.test(text);
    const goal = concrete.some(t=>action.test(t) && /\b(?:so that|in order to|to (?:help|avoid|reduce|increase|prevent|improve|make|keep|save|let|allow)|needs?|wants?|requires?|goal|purpose|instead of|without|can|should|must|shall)\b/i.test(t));
    row("Purpose and audience", 5*Number(actors)+5*Number(goal),
        !actors?"Name the intended users.":!goal?"Describe the outcome users need.":"5 points each for audience and purpose.");
    // Count meaningful, distinct behaviors. Changing just a number does not create another feature.
    const requirements = new Map();
    for(const clause of concrete.flatMap(t=>t.split(/,\s+|\s+and\s+(?=(?:send|show|allow|pay|cancel|add|book|let|provide|support|limit|give|notify|display|include|offer)\w*\b)/i))){
        const tokens=clean(clause).split(" ").filter(w=>! /^(the|a|an|to|and|can|could|must|should|shall|will|please|be|able|system|project|needs|requires|include|allow|allows|let|lets|users?|guests?|customers?)$/.test(w));
        const key=[...new Set(tokens.filter(w=>w.length>1 && !/^\d+$/.test(w)))].sort().join(" ");
        const feature = /^(?:the project should include|include|add|implement|support|provide)\s+/i.test(clause);
        const detail = /\b(?:provider|deadline|budget|language|currency|capacity|platform|timezone|time zone|method|policy|format|device|payment|hosting|reminder|integration|authentication|analytics|dashboard|discount|coupon|mobile|responsive|loyalty)\b/i.test(clause);
        if(!key || invalid(clause) || (!key.includes(" ") && !feature && !bound.test(clause)))continue;
        if(!action.test(clause) && !feature && !detail && !bound.test(clause))continue;
        const measurable=bound.test(clause);
        const observable=condition.test(clause) && outcome.test(clause);
        const boundary=/\b(out of scope|exclude|excluding|limited to|only|must not|cannot|will not|not included|restricted to|except)\b/i.test(clause);
        const scope=vague.test(clean(clause))?1:4;
        const evidence=5*Number(measurable)+4*Number(observable)+2*Number(boundary);
        const existing=requirements.get(key);
        if(!existing || scope+evidence>existing.scope+existing.evidence)
            requirements.set(key,{scope,evidence,measurable,observable,boundary});
    }
    const entries=[...requirements.values()];
    const sum=key=>entries.reduce((n,r)=>n+Number(r[key]),0);
    const clearCount=entries.filter(r=>r.scope===4).length;
    row("Functional scope",sum("scope"),entries.length
        ? clearCount+" clear actions × 4 · "+(entries.length-clearCount)+" vague actions × 1"
        : "Describe what users can do and what they act on.");
    row("Testable outcomes",sum("evidence"),sum("evidence")
        ? sum("measurable")+" measurable rules × 5 · "+sum("observable")+" conditional outcomes × 4 · "+sum("boundary")+" boundaries × 2"
        : "Add a measurable limit or state what happens when a condition is met.");
    const topics = new Map();
    const keyOf = t=>clean(t).replace(/s\b/g,"");
    const questions = [...(data.client_questions || []),...pairs.filter(p=>!(data.client_questions||[]).some(q=>clean(q.question)===clean(p.question)))];
    for(const entry of [...(data.missing_decisions || []),...questions,...(data.deliverables || []).filter(x=>x.status==="needs_clarification")]){
        const topic = entry.topic || entry.related_topic || entry.title || entry.question;
        if(topic) topics.set(keyOf(topic),topic);
    }
    const resolved = new Set();
    const clauses = concrete.flatMap(t=>t.split(/,|\band\b/i));
    for(const pair of pairs){
        const a=String(pair.answer||"").trim();
        const q=questions.find(q=>clean(q.question)===clean(pair.question));
        if(!q || !a || uncertain.test(a) || vague.test(a))continue;
        const binary=/^(yes|no)$/i.test(a) && /^(should|can|will|is|are|do|does|must)\b/i.test(q.question);
        const numeric=/^\d+(\.\d+)?$/.test(a) && /\b(how many|how much|limit|number|maximum|minimum|capacity)\b/i.test(q.question);
        if(binary||numeric||(!invalid(a)&&/[\p{L}]{2}/u.test(a)&&!/(.)\1{3}/i.test(a))){
            resolved.add(keyOf(q.related_topic||q.question));
        }
    }
    for(const [key,topic] of topics){
        if(resolved.has(key))continue;
        const tokens=[...words(topic)].filter(w=>!["the","and","for","what","which","how","should","will","are","with"].includes(w));
        if(!tokens.length)continue;
        const specific=clauses.some(line=>{
            const sentence=clean(line);
            const matches=tokens.every(w=>sentence.includes(w.replace(/s$/,"")));
            return matches && !vague.test(sentence) && (bound.test(line) ||
                /\b(?:via|using|through|use|supports?|accepts?|provider is)\s+[a-z0-9]+/i.test(sentence));
        });
        if(specific)resolved.add(key);
    }
    const unresolved=[...topics].filter(([key])=>!resolved.has(key));
    row("Decisions",resolved.size*5,resolved.size+" resolved topics × 5"+(unresolved.length?" · Clarify "+unresolved[0][1]+".":""));
    const unclear=[...new Set((data.unclear_wording||[]).map(u=>clean(u.quote)).filter(q=>q&&allText.includes(q)))];
    const weak=lines.filter(t=>vague.test(clean(t))||unclear.some(q=>clean(t).includes(q))||uncertain.test(t)||t.endsWith("?")||/\b(?:an? that|an? and|the that)\b/i.test(t));
    const penalty=2*unresolved.length+3*weak.length;
    const credit=checks.reduce((n,r)=>n+r.earned,0);
    row("Open issues",-Math.min(credit,penalty),unresolved.length+" open topics × −2 · "+weak.length+" unclear statements × −3. The score starts at zero.");
    const total=checks.reduce((n,r)=>n+r.earned,0);
    // Milestones are local review guidelines. Scores keep growing beyond them.
    const label=!total?"Needs detail":total<15?"Early draft":total<30?"Developing":
        unresolved.length||weak.length||!clearCount||!sum("evidence")||!actors||!goal?"Needs review":"Ready for review";
    return {total,label,checks,openTopics:unresolved.map(([,label])=>label),unresolved:unresolved.length,unclear:unclear.length,topics:topics.size};
}


function DecisionGroup({ kind, title, decisions, titleField, detailField }) {
    if (!decisions?.length) return null;

    return (
        <section className={`decision-group decision-group-${kind}`}>
            <h3>{title}</h3>
            <ul>{decisions.map((item, index) => (
                <li key={`${item[titleField]}-${index}`}>
                    <strong className="decision-tag">{item[titleField]}</strong>
                    <p>{item[detailField]}</p>
                </li>
            ))}</ul>
        </section>
    );
}

const workspacePages = [
    ["brief", "Brief"],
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
        return <RequireSession><SyncedProject key={briefId} id={briefId} /></RequireSession>;
    }
    if (params.has("example")) {
        const example = exampleBriefs.find(({ slug }) => slug === params.get("example")) ?? exampleBriefs[0];
        return <BriefWorkspace key={example.slug} exampleBrief={example} />;
    }
    if (user && lastProjectId) {
        return <Navigate to={`/dashboard?id=${encodeURIComponent(lastProjectId)}`} replace />;
    }

    return (
        <main className="dashboard-page">
            <div className="dash-card workspace-message">
                <h1>Workspace</h1>
                {user === undefined ? <p role="status">Checking your session…</p> : (
                    <>
                        <p>Start a brief to bring a project into your workspace.</p>
                        <div className="brief-actions"><Link className="button button-primary" to="/create">Create brief</Link></div>
                    </>
                )}
            </div>
        </main>
    );
}

function SyncedProject({ id }) {
    const [ready,setReady] = useState(false);
    const [error,setError] = useState("");
    useEffect(() => {
        let active = true;
        function report(event) {
            if (event.detail.id === id) setError(event.detail.message);
        }
        window.addEventListener("workspace-error", report);
        openWorkspace(id, () => active)
            .then(() => { if (active) setReady(true); })
            .catch(e => { if (active) setError(e.message); });
        return () => {
            active = false;
            window.removeEventListener("workspace-error", report);
        };
    }, [id]);
    return <>
        {error && <div role="alert">Sync stopped. {error} Copy unsaved changes before reloading.</div>}
        {ready ? <BriefWorkspace briefId={id} /> : !error && <p>Loading project…</p>}
    </>;
}

function BriefWorkspace({ briefId, exampleBrief = exampleBriefs[0] }) {
    const { recordBrief } = useOutletContext();
    const { pathname, search, hash } = useLocation();
    const viewParam = new URLSearchParams(search).get("view");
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
    const [selectedSuggestions, setSelectedSuggestions] = useState([]);
    const [suggestionRefresh, setSuggestionRefresh] = useState({ key: "", error: "" });
    const [suggestionRetry, setSuggestionRetry] = useState(0);
    const [revisionPending, setRevisionPending] = useState(false);
    const [briefDraft, setBriefDraft] = useState({ title: "", summary: "" });
    const [localRevision, setLocalRevision] = useState(() => readBriefRevision(briefId));

    const [previousScore, setPreviousScore] = useState(null);
    function updateRevision(changes) {
        if (briefId) setLocalRevision(saveBriefRevision(briefId, changes));
        else setLocalRevision(current => ({ ...current, ...changes }));
        if ("summary" in changes || "answerBullets" in changes) setPreviousScore(readiness.total);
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
        if (briefId && pathname === "/dashboard" && !params.has("id") && !params.has("briefId")) {
            params.set("id", briefId);
        }
        if (page === "brief") params.delete("view");
        else params.set("view", page);
        return { pathname, search: params.toString() };
    }

    useEffect(() => {
        if (briefId) saveSection(briefId,"board",board);
        try { localStorage.setItem(boardKey, JSON.stringify(board)); }
        catch { /* Board details remain available in this session. */ }
    }, [boardKey, board, briefId]);

    useEffect(() => {
        if (!briefId) return undefined;
        let cancelled = false;
        fetch(`${API_BASE_URL}/api/v1/briefs/${briefId}`, { credentials: "include" })
            .then(async (response) => {
                const result = await response.json().catch(() => ({}));
                if (!response.ok) throw new Error(result.detail || `Request failed (${response.status})`);
                return result;
            })
            .then((result) => { if (!cancelled) setBrief(result); })
            .catch((fetchError) => { if (!cancelled) setError(fetchError.message); });
        return () => { cancelled = true; };
    }, [briefId]);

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
    const { originalRequest, priorAnswers, technicalLevel } = splitBriefRequest(localRevision.request ?? data.original_request);
    const deliverables = data.deliverables || [];
    const keys = useMemo(() => itemKeys(data.deliverables || []), [data.deliverables]);
    const deliverableTitles = new Set(deliverables.map(({ title }) => normalizedTitle(title)));
    const recommendations = [...new Map(recommendationsFor(data).map((idea) => [normalizedTitle(idea.title), idea]))]
        .filter(([key]) => !deliverableTitles.has(key) && !board.dismissed.includes(key));
    const history = priorAnswers.find(item => item.question === "Requested brief changes")?.answer || "";
    const applied = new Set(localRevision.appliedSuggestions || []);
    const addedSuggestions = new Map(Object.entries(localRevision.addedSuggestionTitles || {}));
    for (const block of history.split(/\r?\n\r?\n/)) {
        if (!block.startsWith("Selected improvements:\n")) continue;
        for (const row of block.split(/\r?\n/).slice(1)) {
            if (!row.startsWith("• Add: ")) continue;
            const title = row.slice(7).trim();
            if (!title) continue;
            const key = normalizedTitle(title);
            addedSuggestions.set(key, title);
            applied.add("Add:" + key);
        }
    }
    const scopeItems = new Map([
        ...[...deliverables.map(({ title }) => title), ...(data.confirmed_requirements || []).map(({ requirement }) => requirement)]
            .filter((title) => typeof title === "string" && title.trim())
            .map((title) => [normalizedTitle(title), title.trim()]),
        ...addedSuggestions,
    ]);
    const available = (action, title) => !applied.has(action + ":" + normalizedTitle(title));
    const pendingSuggestions = (ideas) => [...new Map(ideas.map(({ title }) => [normalizedTitle(title), title]))]
        .filter(([key]) => !scopeItems.has(key) && !board.dismissed.includes(key) && available("Add", key))
        .map(([, title]) => title);
    const recommendedTitles = pendingSuggestions(recommendations.map(([, idea]) => idea));
    const freshTitles = localRevision.freshSuggestions || [];
    const newSuggestions = [...new Set([...recommendedTitles,
        ...pendingSuggestions(freshTitles.map(title => ({ title }))),
    ])];
    const removable = [...scopeItems.values()].filter(title => available("Remove", title));
    const missingCount = data.missing_decisions?.length || 0;
    const unclearCount = data.unclear_wording?.length || 0;
    const openCount = missingCount + unclearCount;
    const requestText = originalRequest || "No original request was saved with this brief.";
    const generatedBrief = data.professional_draft?.trim();
    const highlights = new Set(localRevision.suggestionSentences?.map(inlineSavedAdditions));
    const suggestionTargets = new Map();
    // Recover the exact wording of additions from revisions saved before targets were stored.
    const untrackedAdditions = [...addedSuggestions].filter(([key]) => !localRevision.addedSuggestionTargets?.[key]);
    if (untrackedAdditions.length) {
        const additions = untrackedAdditions.map(([, title]) => "• Add: " + title).join("\n");
        integrateSuggestions(
            (generatedBrief || originalRequest) + "\n\nRequested changes\n\nSelected improvements:\n" + additions,
            localRevision.suggestionSentences ? new Set() : highlights,
            suggestionTargets,
        );
    }
    for (const [key, target] of Object.entries(localRevision.addedSuggestionTargets || {})) {
        suggestionTargets.set(key, inlineSavedAdditions(target));
    }
    const briefBase = inlineSavedAdditions(
        integrateSuggestions(localRevision.summary ?? (generatedBrief || originalRequest), highlights, suggestionTargets),
    );
    const activeHighlights = [...highlights].filter(sentence => briefBase.includes(sentence));
    const answerBullets = clarificationBullets(localRevision, data.client_questions || [], priorAnswers);
    const briefBody = [briefBase, answerBullets.map(answer => "• " + answer).join("\n")].filter(Boolean).join("\n\n");
    const readiness = (() => {
        let pairs = localRevision.readinessAnswers;
        if (!pairs && (localRevision.answersText !== undefined || localRevision.answerBullets)) {
            const recorded = priorAnswers.filter(p=>!["Requested brief changes","Current project brief"].includes(p.question));
            try {
                const raw = JSON.parse(localStorage.getItem("briefready-clarification-answers-"+(briefId || exampleStorageKey)) || "{}");
                const saved = (data.client_questions || []).map(q=>({
                    question:q.question, answer:raw[JSON.stringify([q.question,q.related_topic])]
                })).filter(p=>typeof p.answer==="string" && p.answer.trim());
                if (saved.length+recorded.length===answerBullets.length) pairs=[...recorded,...saved];
            } catch { /* Older saved briefs may have no answer records. */ }
        }
        return scoreBrief(briefBase,data,answerBullets,pairs || priorAnswers.filter(p=>!["Requested brief changes","Current project brief"].includes(p.question)));
    })();
    const scoreChange = previousScore === null ? null : readiness.total - previousScore;
    const scoreNote = scoreChange === null ? "" : scoreChange === 0 ? "Score unchanged"
        : (scoreChange > 0 ? "+" : "−") + Math.abs(scoreChange) + (Math.abs(scoreChange) === 1 ? " point" : " points");
    const latestPairs = localRevision.readinessAnswers ?? priorAnswers;
    const exportFacts = evidence(data, originalRequest, latestPairs, briefBody);
    const decisionSummary = [readiness.total+" points", readiness.label, scoreNote].filter(Boolean).join(" · ");
    const briefText = [data.title, briefBody].filter(Boolean).join("\n\n");
    const excludedSuggestionTitles = JSON.stringify([...new Set([
        ...recommendationsFor(data).map(({ title }) => title),
        ...scopeItems.values(),
        ...board.dismissed,
        ...(localRevision.seenSuggestions || []),
        ...freshTitles,
    ])]);
    const remainingSuggestionBudget = MAX_GENERATED_SUGGESTIONS - freshTitles.length;
    const refillCount = Math.min(remainingSuggestionBudget, MIN_READY_SUGGESTIONS - newSuggestions.length);
    const refreshKey = briefId && brief && briefBody.trim() && refillCount > 0 && !revisionPending && !saving
        ? JSON.stringify([briefText, excludedSuggestionTitles, refillCount, suggestionRetry])
        : "";
    const refreshError = suggestionRefresh.key === refreshKey ? suggestionRefresh.error : "";
    const refreshingSuggestions = Boolean(refreshKey && !refreshError);

    useEffect(() => {
        if (!refreshKey) return undefined;
        let current = true;
        // Defer the request so React's development effect replay does not send it twice.
        const timer = window.setTimeout(async () => {
            setSuggestionRefresh({ key: refreshKey, error: "" });
            const [currentBrief, excludedTitles, count] = JSON.parse(refreshKey);
            const previous = JSON.parse(excludedTitles);
            try {
                const titles = await generateFreshSuggestions(briefId, currentBrief, previous, count, () => current);
                if (!current) return;
                const latest = readBriefRevision(briefId);
                const savedTitles = latest.freshSuggestions || [];
                const seen = new Set([...(latest.seenSuggestions || []), ...savedTitles].map(normalizedTitle));
                const additions = titles.filter(title => !seen.has(normalizedTitle(title)))
                    .slice(0, Math.max(0, MAX_GENERATED_SUGGESTIONS - savedTitles.length));
                setLocalRevision(saveBriefRevision(briefId, {
                    freshSuggestions: [...savedTitles, ...additions],
                    seenSuggestions: [...new Set([...(latest.seenSuggestions || []), ...previous, ...additions])],
                }));
            } catch (error) {
                if (current) setSuggestionRefresh({ key: refreshKey, error: error.message });
            }
        }, 0);
        return () => {
            current = false;
            window.clearTimeout(timer);
        };
    }, [briefId, refreshKey]);


    function showNotice(message, kind = "success") {
        setNotice({ message, kind });
    }

    async function copyText(text, successMessage, notify = showNotice) {
        try {
            await navigator.clipboard.writeText(text);
            notify(successMessage);
        } catch {
            notify("Clipboard access is unavailable. Select and copy the text instead.", "error");
        }
    }

    function showOriginalRequest() {
        setRequestNotice("");
        requestDialog.current?.showModal();
    }

    async function persistDeliverables(nextItems, nextRequirements = data.confirmed_requirements || []) {
        if (saveInFlight.current) return;
        const updatedBrief = { ...data, deliverables: nextItems, confirmed_requirements: nextRequirements };
        setBrief(updatedBrief);
        if (!briefId || !data.version) return;
        saveInFlight.current = true;
        setSaving(true);
        try {
            const result = await patchChecklist(briefId, {
                version: data.version, deliverables: nextItems, confirmed_requirements: nextRequirements,
            });
            setBrief(result);
            showNotice("Checklist changes saved.");
        } catch (saveError) {
            showNotice(`${saveError.message} Your changes remain on this page.`, "error");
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
        if (!item || stageFor(item, board.cards[key]) === stage) return;
        if (!BOARD_STAGES.some(([value]) => value === stage)) return;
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

    function suggestionLabel(action, title) {
        const key = normalizedTitle(title);
        return action === "Add" ? title : localRevision.editedSuggestionLabels?.[key] || localRevision.editedPhrases?.[key] || title;
    }

    function toggleSuggestion(action, title) {
        setSelectedSuggestions((current) => {
            const previous = current.find((item) => item.title === title);
            const remaining = current.filter((item) => item.title !== title &&
                !(action === "Edit" && item.action === "Edit"));
            const key = normalizedTitle(title);
            const trackedTarget = inlineSavedAdditions(localRevision.editedPhrases?.[key] || suggestionTargets.get(key) || "");
            const target = addedSuggestions.has(key)
                ? trackedTarget && briefBase.includes(trackedTarget) ? trackedTarget : ""
                : trackedTarget || suggestionTarget(briefBase, title);
            return previous?.action === action ? remaining : [...remaining, { action, title, target, label: suggestionLabel(action, title) }];
        });
    }

    function focusOverviewTile(tile) {
        requestAnimationFrame(() => {
            const trigger = document.getElementById(`overview-tile-${tile}`);
            trigger?.focus({ preventScroll: true });
            trigger?.scrollIntoView({ block: "nearest" });
        });
    }

    function toggleOverviewTile(tile) {
        setExpandedTile((current) => current === tile ? "" : tile);
        focusOverviewTile(tile);
    }

    async function applyBriefChanges({ selections, notes }) {
        if (saveInFlight.current) throw new Error("A project save is already in progress. Please retry.");
        const shouldSave = Boolean(briefId && data.version);
        if (shouldSave) {
            saveInFlight.current = true;
            setSaving(true);
        }
        try {
            const suggestionsToRevise = [];
            const appliedSelections = [];
            let draft = briefBase;
            let savedRequest;
            for (const item of selections) {
                const { action, title, target } = item;
                if (action === "Remove") {
                    const key = normalizedTitle(title);
                    const tracked = target === suggestionTargets.get(key) || activeHighlights.includes(target);
                    const revised = removeBriefSuggestion(draft, target, tracked);
                    if (revised !== draft) {
                        draft = revised || "No project scope is currently listed in this draft.";
                        appliedSelections.push(item);
                        continue;
                    }
                }
                if (action === "Add") appliedSelections.push(item);
                else suggestionsToRevise.push(item);
            }
            if (notes || suggestionsToRevise.length) {
                savedRequest = formatBriefRequest(originalRequest,
                    priorAnswers.filter(({ question }) => !["Requested brief changes", "Current project brief"].includes(question)),
                    technicalLevel);
                if (savedRequest.length > MAX_REQUEST_LENGTH) {
                    throw new Error("The request and clarifications exceed 20,000 characters. Shorten the request before revising the brief.");
                }
                const response = await fetch(`${API_BASE_URL}/api/v1/briefs/revise-draft`, {
                    method: "POST",
                    credentials: "include",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        original_request: originalRequest,
                        current_draft: draft,
                        request_context: savedRequest,
                        instruction: notes,
                        selected: suggestionsToRevise.map(({ action, title, target, replacement }) => ({
                            action, title, target: target || "", replacement: replacement || "",
                        })),
                    }),
                });
                const revision = await response.json().catch(() => ({}));
                if (!response.ok) throw new Error(revision.detail || "Could not revise the brief. Please retry.");
                if (revision.clarification_needed && notes) {
                    throw new Error(`Please clarify this before applying the change: ${revision.clarification_needed}`);
                }
                if (revision.clarification_needed) {
                    // A selected card already identifies the request. Keep direct changes
                    // and leave any unmatched removals available instead of asking questions.
                    for (const item of suggestionsToRevise) {
                        if (item.action !== "Edit") continue;
                        if (item.target && draft.includes(item.target)) {
                            draft = draft.replace(item.target, () => item.replacement);
                        } else {
                            draft = [draft, item.replacement].filter(Boolean).join("\n");
                        }
                        appliedSelections.push(item);
                    }
                } else if (typeof revision.professional_draft !== "string" || !revision.professional_draft.trim()) {
                    throw new Error("Gemini returned an empty revision. Please retry.");
                } else {
                    const revised = revision.professional_draft.trim();
                    if (revised !== draft.trim()) appliedSelections.push(...suggestionsToRevise);
                    draft = revised;
                }
            }

            const unappliedCount = selections.length - appliedSelections.length;
            if (unappliedCount && !appliedSelections.length && !notes) {
                showNotice("No matching text was changed in the brief. The suggestion is still available.");
                return;
            }
            const additions = appliedSelections.filter(({ action }) => action === "Add");
            const { summary, suggestionSentences, addedSuggestionTargets } = applyBriefAdditions(
                draft, additions, activeHighlights, Object.fromEntries(suggestionTargets),
            );
            const completed = new Set(applied);
            const addedTitles = { ...localRevision.addedSuggestionTitles };
            const editedPhrases = { ...localRevision.editedPhrases };
            const editedLabels = { ...localRevision.editedSuggestionLabels };
            for (const { action, title, replacement } of appliedSelections) {
                const key = normalizedTitle(title);
                completed.add(action + ":" + key);
                if (action === "Add") addedTitles[key] = title;
                if (action === "Edit") {
                    editedLabels[key] = replacement;
                    if (summary.includes(replacement)) editedPhrases[key] = replacement;
                }
                if (action === "Remove") {
                    delete addedTitles[key];
                    delete addedSuggestionTargets[key];
                    delete editedPhrases[key];
                    delete editedLabels[key];
                }
            }

            let updatedBrief = { ...data, professional_draft: summary };
            if (shouldSave && summary !== generatedBrief) {
                updatedBrief = await patchChecklist(briefId, {
                    version: data.version,
                    professional_draft: summary,
                });
            }
            setBrief(updatedBrief);
            updateRevision({
                ...(savedRequest ? { request: savedRequest } : {}),
                summary: shouldSave ? undefined : summary,
                suggestionSentences,
                addedSuggestionTargets,
                addedSuggestionTitles: addedTitles,
                editedPhrases,
                editedSuggestionLabels: editedLabels,
                appliedSuggestions: [...completed],
                removed: [],
            });
            showNotice(unappliedCount
                ? "Brief updated. Suggestions without matching text are still available."
                : shouldSave ? "Brief saved to this project." : "Example brief updated.");
        } finally {
            if (shouldSave) {
                saveInFlight.current = false;
                setSaving(false);
            }
        }
    }

    function showBriefEditor() {
        setBriefDraft({ title: data.title || "", summary: briefBase });
        briefEditorDialog.current.showModal();
    }

    function closeBriefEditor() {
        briefEditorDialog.current.close();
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
                    body: JSON.stringify({ version: data.version, title }),
                });
                const result = await response.json().catch(() => ({}));
                if (!response.ok) throw new Error(result.detail || "Could not save the brief.");
                setBrief(result);
                showNotice("Brief title saved. Your summary is saved in this browser.");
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
            <main className="dashboard-page">
                <div className="dash-card workspace-message" role={error ? "alert" : "status"}>
                    <h1>{error ? "Couldn’t load this brief" : "Loading brief…"}</h1>
                    {error && <><p>{error}. Check the connection and try again.</p><div className="brief-actions"><button className="button button-primary" type="button" onClick={() => window.location.reload()}>Try again</button><Link className="button button-secondary" to="/dashboard?example=e-commerce">View example</Link></div></>}
                </div>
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
            <DecisionGroup kind="unclear" title="Unclear wording" decisions={data.unclear_wording} titleField="quote" detailField="reason" />
            <DecisionGroup kind="missing" title="Missing details" decisions={data.missing_decisions} titleField="topic" detailField="description" />
            {!openCount && <p className="empty-state">No open decisions.</p>}
        </>
    );

    const checklist = (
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
                        {!adding && <button className="button button-secondary" type="button" onClick={() => setAdding(true)} disabled={saving}>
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
                        items={deliverables}
                        keys={keys}
                        cards={board.cards}
                        optimized={board.optimized}
                        onToggleCard={(key, collapsed) => updateBoardCard(key, { collapsed })}
                        saving={saving}
                        onRemove={removeDeliverable}
                        onMove={moveDeliverable}
                        onToggleComplete={toggleComplete}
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
                                    <button type="button" className="button button-secondary" onClick={() => acceptRecommendation(idea.title)} disabled={saving} aria-label={`Add ${idea.title} to board`}>Add</button>
                                    <button type="button" className="icon-button" onClick={() => setBoard((current) => ({ ...current, dismissed: [...current.dismissed, key] }))} aria-label={`Dismiss recommendation: ${idea.title}`}><i className="bi bi-x-lg" aria-hidden="true" /></button>
                                </div>
                            </li>
                        ))}</ul> : <p className="empty-state">No recommendations to review.</p>}
                    </section>
                </>
            )}
            {checklistView === "list" && <>
                <div className="deliverables-table-head"><span>Deliverable</span><span>Scope status</span><span>Actions</span></div>
                <ul className="deliverables-list">
                    {deliverables.map((item, index) => <li key={`${item.title}-${index}`} className={item.completed ? "is-complete" : ""}>
                        <div className="deliverable-main"><label className="check-control"><input type="checkbox" checked={Boolean(item.completed)} disabled={saving} onChange={() => toggleComplete(index)} aria-label={`Mark ${item.title} ${item.completed ? "not done" : "done"}`} /></label>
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
                        <select className={`scope-select ${item.status === "confirmed" ? "is-confirmed" : "is-proposed"}`} value={item.status === "confirmed" ? "confirmed" : "needs_clarification"} disabled={saving} onChange={(event) => changeScope(index, event.target.value)} aria-label={`Scope status for ${item.title}`}><option value="needs_clarification">Suggested</option><option value="confirmed">Confirmed</option></select>
                        <div className="deliverable-actions">{editingIndex === index ? <><button key="save" type="submit" form="deliverable-edit-form" className="row-action save-row" disabled={!editValue.trim() || saving} aria-label="Save deliverable"><i className="bi bi-check2" aria-hidden="true" /></button><button type="button" className="row-action" onClick={() => { setEditingIndex(-1); setEditValue(""); setEditEvidence(""); }} aria-label="Cancel edit"><i className="bi bi-x-lg" aria-hidden="true" /></button></> : <><button key="edit" type="button" className="row-action" onClick={() => { setEditingIndex(index); setEditValue(item.title); setEditEvidence(item.source_quote || ""); }} aria-label={`Edit ${item.title}`}><i className="bi bi-pencil" aria-hidden="true" /></button><button type="button" className="row-action delete-row" onClick={() => removeDeliverable(index)} disabled={saving} aria-label={`Remove ${item.title}`}><i className="bi bi-trash3" aria-hidden="true" /></button></>}</div>
                    </li>)}
                    {!deliverables.length && <li className="checklist-empty">No deliverables yet. Add the first item below.</li>}
                </ul>
                {adding ? addForm : (
                    <button className="add-deliverable-button" type="button" onClick={() => setAdding(true)} disabled={saving}><i className="bi bi-plus-lg" aria-hidden="true" />Add deliverable</button>
                )}
            </>}
            <div className="checklist-footnote"><i className="bi bi-info-circle" aria-hidden="true" />Suggested items are editable. Confirm scope before sharing with the client.{saving && <span className="saving-label">Saving…</span>}</div>
        </article>
    );

    const suggestionTiles = [
        { name: "new-suggestions", action: "Add", label: "New suggestions", icon: "bi-plus-circle", options: newSuggestions, empty: "No new suggestions for this brief." },
        { name: "edit-suggestions", action: "Edit", label: "Edit suggestions", icon: "bi-pencil-square", options: removable, empty: "No scope items to edit." },
        { name: "remove-suggestions", action: "Remove", label: "Remove suggestions", icon: "bi-dash-circle", options: removable, empty: "No scope items to remove." },
    ];
    const suggestionCards = Object.fromEntries(suggestionTiles.map(({ name, action, label, icon, options, empty }) => {
        const selectedCount = selectedSuggestions.filter((item) => item.action === action).length;
        return [name, (
            <OverviewTile key={name} name={name} label={label} icon={icon}
                expanded={expandedTile === name} onToggle={toggleOverviewTile}
                detail={`${options.length} available${action === "Add" && refreshingSuggestions ? " · Generating with AI…" : ""}`}
                panel={(
                    <div className="dash-card dashboard-suggestion-options">
                        {options.map((title) => (
                            <button key={title} type="button" disabled={saving || revisionPending}
                                aria-pressed={selectedSuggestions.some((item) => item.action === action && item.title === title)}
                                onClick={() => toggleSuggestion(action, title)}>
                                {suggestionLabel(action, title)}
                            </button>
                        ))}
                        {action === "Add" && refreshingSuggestions ? (
                            <p className="empty-state" role="status">Generating suggestions from the updated brief…</p>
                        ) : action === "Add" && refreshError ? (
                            <>
                                <p className="empty-state" role="alert">{refreshError}</p>
                                <button type="button" onClick={() => setSuggestionRetry((attempt) => attempt + 1)}>Retry AI suggestions</button>
                            </>
                        ) : action === "Add" && briefId && remainingSuggestionBudget <= 0 ? (
                            <p className="empty-state">This project has reached its limit of {MAX_GENERATED_SUGGESTIONS} AI suggestions.</p>
                        ) : !options.length && <p className="empty-state">{empty}</p>}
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
                accessibleLabel={`Readiness score, ${readiness.total} points, ${readiness.label} ${scoreNote}`}
                detail={[readiness.label, scoreNote].filter(Boolean).join(" · ")}
                panel={(
                    <div className="dash-card dashboard-readiness-panel" style={{gap:12}}>
                        <h3 style={{margin:0}}>Readiness benchmark</h3>
                        <p style={{margin:0}}>These points measure how clearly the brief describes the goal, users, scope and testable outcomes. They do not indicate client approval.</p>
                        {readiness.openTopics.length > 0 && <p style={{margin:0}}>Clarify next · {readiness.openTopics.slice(0,5).join(" · ")}</p>}
                        <p style={{margin:0}}>Answer open questions and replace vague phrases with observable outcomes. Review the checks below for missing details.</p>
                        <div style={{display:"grid",gap:10}}>
                            {readiness.checks.map(({label,earned,note})=>(
                                <div key={label} style={{borderTop:"1px solid var(--line)",paddingTop:10}}>
                                    <div style={{display:"flex",justifyContent:"space-between",gap:8}}>
                                        <strong>{label}</strong>
                                        <strong style={{color:"var(--red)",whiteSpace:"nowrap"}}>{earned>0?"+":""}{earned}</strong>
                                    </div>
                                    <div style={{color:"var(--muted)",fontSize:"0.88rem",marginTop:4,overflowWrap:"anywhere"}}>{note}</div>
                                </div>
                            ))}
                        </div>
                        <p style={{fontSize:"0.85rem",margin:0,padding:10,background:"var(--rose)",borderRadius:8}}>
                            {readiness.unresolved} open decision topics · {readiness.unclear} flagged phrases still present.
                            {" "}15 points marks a developing brief. Review starts at 30 with clear scope, purpose, testable rules and no flagged gaps. Scores can keep growing.
                        </p>
                    </div>
                )}
            >
                <span aria-hidden="true" style={{display:"flex",alignItems:"baseline",gap:6,color:"var(--red)",fontWeight:650,fontVariantNumeric:"tabular-nums"}}>
                    <span style={{fontSize:"1.7rem"}}>{readiness.total}</span>
                    <span style={{fontSize:"0.95rem"}}>points</span>
                </span>
            </OverviewTile>
        ),
    };
    const visibleTiles = [...suggestionTiles.map(({ name }) => name), "readiness"];
    const orderedTiles = expandedTile ? [expandedTile, ...visibleTiles.filter((tile) => tile !== expandedTile)] : visibleTiles;

    return (
        <main className="dashboard-page">
            <header className="dashboard-heading">
                <h1>{data.title || "Project brief"}</h1>
            </header>

            <div className="workspace-toolbar">
                <nav className="workspace-index" aria-label="Project brief navigation">
                    {workspacePages.map(([page, label]) => (
                        <Link key={page} to={viewTarget(page)} aria-current={view === page ? "page" : undefined}>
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
                <article className="dash-card request-card workspace-text-card" aria-labelledby="request-preview-title">
                    <header className="card-heading request-card-heading">
                        <span className="card-icon"><i className="bi bi-chat-left-text" aria-hidden="true" /></span>
                        <h2 id="request-preview-title">Request</h2>
                        <button className="button button-secondary" type="button" aria-haspopup="dialog" aria-controls="original-request-dialog" onClick={showOriginalRequest}>
                            View full request
                        </button>
                    </header>
                    <RequestPreview request={requestText} />
                    <RequestChanges
                        selected={selectedSuggestions}
                        onToggleSuggestion={toggleSuggestion}
                        onClearSuggestions={() => setSelectedSuggestions([])}
                        pending={revisionPending}
                        setPending={setRevisionPending}
                        disabled={saving}
                        onApply={applyBriefChanges}
                    />
                </article>

                <dialog id="original-request-dialog" ref={requestDialog} className="project-document-dialog original-request-dialog" aria-labelledby="original-request-title">
                    <header className="card-heading">
                        <h2 id="original-request-title">Original request</h2>
                        <button className="icon-button" type="button" onClick={() => requestDialog.current.close()} aria-label="Close original request">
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

                <dialog id="brief-editor-dialog" ref={briefEditorDialog} className="project-document-dialog brief-editor-dialog" aria-labelledby="brief-editor-title">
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
                            <p className="brief-readiness-details" role="status" aria-atomic="true">
                                {decisionSummary}
                            </p>
                        </div>
                        <button className="icon-button" type="button" aria-label="Copy project brief" onClick={() => copyText(copyBrief(data, exportFacts), "Project brief copied.")}>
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
                    <ProjectDocuments brief={data} originalRequest={originalRequest} answers={latestPairs} summary={briefBody} edited={localRevision.summary !== undefined && !localRevision.suggestionSentences?.length} />
                    </div>
                </article>

                <section className="dashboard-summary" aria-label="Brief overview">
                    {orderedTiles.map((tile) => overviewTiles[tile])}
                </section>

                <div className="dashboard-detail dashboard-questions-full">
                    <ClarificationQuestions
                        briefId={briefId}
                        exampleStorageKey={exampleStorageKey}
                        onRevise={async (responses) => {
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
                            updateRevision({ answerBullets: lines, answersText: "", readinessAnswers: pairs });
                        }}
                        items={data.client_questions || []}
                        technicalLevel={technicalLevel}
                        originalRequest={originalRequest}
                        priorAnswers={priorAnswers}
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
