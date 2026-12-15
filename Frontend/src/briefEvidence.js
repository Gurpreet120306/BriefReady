export const pending = "To be confirmed";
export const proposal = "Proposed — Requires client approval";
export const disclaimer = "AI-assisted draft. Unconfirmed requirements and proposed recommendations require stakeholder approval before implementation.";
export const clean = value => typeof value === "string" && !/^(?:undefined|null|\[object Object\])$/i.test(value.trim()) ? value.trim() : "";
const key = text => clean(text).toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
const excluded = /\b(?:exclude[ds]?|excluding|without|no|do not|don't|must not|out of scope|not included|not required|never)\b/i;
const tentative = /\b(?:maybe|possibly|later|proposed|could|optional|undecided|unsure|unconfirmed|tbd|to be (?:confirmed|agreed)|not sure|not decided|might)\b/i;
const unique = values => [...new Map(values.filter(clean).map(v=>[key(v),clean(v)])).values()];
const split = text => clean(text).split(/(?<=[.!?])\s+|[\n;]+/).map(clean).filter(Boolean);
const dateText = date => date && Number.isFinite(+new Date(date)) ?
    new Date(date).toLocaleDateString("en-GB",{day:"numeric",month:"long",year:"numeric"}) : pending;

export function openQuestions(items, answers=[]) {
    const done = new Set(answers.filter(a=>clean(a.answer) && !tentative.test(a.answer)).map(a=>key(a.question)));
    const seen = new Set();
    return items.filter(item=>{
        const k = key(item.question);
        if (!k || done.has(k) || seen.has(k)) return false;
        seen.add(k);
        return true;
    });
}

export function evidence(brief, original, pairs=[], summary="", author="", edited=false) {
    const answers = pairs.filter(a=>clean(a.answer) && !["Requested brief changes","Current project brief","BriefReady intake preferences"].includes(a.question));
    const questions = brief.client_questions || [];
    const open = openQuestions(questions,answers);
    const topic = q=>key(q.related_topic);
    const missing = (brief.missing_decisions || []).filter(d=>{
        const linked = questions.filter(q=>topic(q) && topic(q)===key(d.topic));
        return !linked.length || linked.some(q=>open.some(o=>key(o.question)===key(q.question)));
    });
    const issues = unique([...open.map(q=>q.question), ...missing.filter(d=>!open.some(q=>topic(q)===key(d.topic)))
        .map(d=>[d.topic,d.description].filter(clean).join(" — "))]);
    const sources = [original,...answers.map(a=>a.answer)].map(clean);
    const lines = sources.flatMap(split);
    const negatives = unique([...lines,...(edited ? split(summary) : [])].filter(line=>excluded.test(line) && !/^no (?:deadline|budget|date)/i.test(line)));
    const supported = item => {
        const quote = clean(item.source_quote);
        return quote && sources.some(s=>s.includes(quote)) && !excluded.test(quote) && !tentative.test(quote)
            && !lines.some(n=>n.includes(quote) && (excluded.test(n) || tentative.test(n)) && !n.startsWith(quote+"."));
    };
    const requirements = (brief.confirmed_requirements||[]).filter(r=>supported(r) && !excluded.test(r.requirement) && !tentative.test(r.requirement)).map(r=>r.requirement);
    const deliverables = (brief.deliverables||[]).filter(d=>d.status==="confirmed" && supported(d)).map(d=>d.title);
    const field = (pattern, known, fallback) => {
        const direct = answers.filter(a=>pattern.test(a.question));
        const values = direct.length ? direct.map(a=>a.answer) : lines.filter(s=>pattern.test(s) && (known.test(s) || /undecided|not set|to be confirmed|unknown|not decided|no deadline/i.test(s)));
        if (values.some(s=>tentative.test(s) || excluded.test(s) || /\?/.test(s))) return fallback;
        const valid = unique(values.filter(s=>known.test(s)));
        return valid.length===1 ? valid[0] : fallback;
    };
    const datePattern = /\b(?:\d{4}-\d\d?-\d\d?|\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{1,2}(?:st|nd|rd|th)?\s+[A-Za-z]{3,9}\s+\d{4}|[A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4})\b/i;
    const launch = field(/\b(launch|deadline|go.live|deliver(?:y)? date|due date|release date)\b/i,datePattern,pending);
    const dates = [/\bdiscovery\b/i,/\bdesign\b/i,/\bbuild phase\b/i,/\btesting\b/i,null,/\bsupport starts\b/i]
        .map(p=>p ? field(p,datePattern,pending) : launch);
    const retention = field(/\b(?:retain|retention|keep data|delete data)\b/i,/\b(?:\d+\s+(?:days?|weeks?|months?|years?)|indefinitely|immediately)\b/i,pending);
    const budget = field(/\b(budget|total cost|project cost|project fee|investment|spend)\b/i,
        /(?:\p{Sc}|INR|USD|GBP|EUR|CAD|AUD|Rs\.?)\s*\d|\d\s*(?:INR|USD|GBP|EUR|CAD|AUD|rupees|dollars)\b/iu,"To be agreed");
    const client = clean(brief.client_name) || clean(brief.clientName) || clean(answers.find(a=>/client.{0,8}name|name of (?:the |your )?(?:client|business|company)/i.test(a.question))?.answer)
        || clean(clean(original).match(/(?:^|\n)client(?: name)?\s*:\s*([^\n;]+)/i)?.[1]) || pending;
    const version = Number.isInteger(brief.version) && brief.version>0 ? "v"+brief.version : "v1.0 — Draft";
    const meta = {client:tentative.test(client) ? pending : client,project:clean(brief.title)||pending,version,author:clean(author)||pending,
        date:dateText(new Date()), revised:dateText(brief.updated_at), launch,budget,dates,retention};
    function trace(value) {
        const quote=clean(value);
        if (!quote) return ["Pending confirmation",pending];
        if (clean(original).includes(quote)) return ["Original client request",quote];
        const pair=answers.find(a=>a.answer.includes(quote) || (a.question+" — "+a.answer).includes(quote));
        if (pair && !tentative.test(pair.answer) && !pair.question.includes(quote))
            return ["User-confirmed clarification",quote];
        if (edited && summary.includes(quote) && !clean(brief.professional_draft).includes(quote))
            return ["User-edited requirement",quote];
        return ["Pending confirmation",summary.includes(quote) ? quote : pending];
    }
    return {meta,issues,missing,open,negatives,requirements,deliverables,trace,original:clean(original),answers,summary};
}

export function copyBrief(brief, facts) {
    const rows = [
        ["PROJECT TITLE",facts.meta.project],["PROJECT OVERVIEW",facts.summary],
        ["CONFIRMED REQUIREMENTS",facts.requirements],["DELIVERABLES",facts.deliverables],
        ["UNCLEAR REQUIREMENTS",(brief.unclear_wording||[]).map(u=>[u.quote,u.reason].filter(clean).join(" — "))],
        ["MISSING INFORMATION",facts.missing.map(d=>[d.topic,d.description].filter(clean).join(" — "))],
        ["EXCLUSIONS",facts.negatives],["QUESTIONS FOR THE CLIENT",facts.open.map(q=>q.question)]
    ];
    return rows.flatMap(([title,body])=>{
        const text = Array.isArray(body) ? unique(body).map(s=>"- "+s).join("\n") : clean(body);
        return text ? [title+"\n"+text] : [];
    }).join("\n\n");
}

export function pdfText(value) {
    return String(value ?? pending).replace(/(\S{24})(?=\S)/gu,"$1\u200b");
}
