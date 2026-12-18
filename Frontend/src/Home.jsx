import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import ProjectPicker from "./ProjectPicker";
import SiteNav from "./SiteNav";
import Brand from "./Brand";
import { closePopup, dialogDismissal, showDialogFrom } from "./popupMotion";
import { exampleBriefs, examplePath } from "./exampleBriefs";
import "./Site.css";
import "./Home.css";

const faqs = [
    {
        question: "Who can start a brief?",
        answer: "Clients can start with their own idea. Freelancers, developers, and agencies can start with a client’s message.",
    },
    {
        question: "What should I include in my request?",
        answer: "Paste the client’s message or describe the project in your own words. Include the goal, known deliverables, and any deadlines or constraints you’ve already agreed on.",
    },
    {
        question: "What’s the difference between a guided brief and generating directly?",
        answer: "A guided brief asks follow-up questions before drafting. Generate directly to get a draft from your initial request, then review any open questions in the brief.",
    },
    {
        question: "What happens if the request is vague?",
        answer: "BriefReady separates unclear wording and missing decisions from confirmed requirements. It suggests follow-up questions to help you resolve the gaps.",
    },
    {
        question: "Who confirms the requirements?",
        answer: "AI organizes the request and flags open questions. You decide what goes into the brief before sharing it.",
    },
    {
        question: "Can I attach reference files?",
        answer: "Yes. You can attach up to six files, each up to 8 MB. Plain-text attachments can inform the draft. Images and other files serve as local references while you fill out the request.",
    },
    {
        question: "Can I edit the brief after it’s generated?",
        answer: "Yes. Open the brief to revise the draft, answer follow-up questions, and update the deliverables checklist as the scope changes.",
    },
    {
        question: "Can I download my brief?",
        answer: "Yes. Open Export in the brief and choose Project brief to download it as a PDF or Word document.",
    },
    {
        question: "Do I need an account to try BriefReady?",
        answer: "You can explore the homepage examples without signing in. Sign in to generate your own brief and access your projects.",
    },
];

function Icon({ name }) {
    return <i className={`bi bi-${name}`} aria-hidden="true" />;
}

function HomeHero({ example, onExampleChange, collected }) {
    return (
        <section className="home-intro">
            <div className="home-intro-inner">
                <div className="home-intro-copy">
                    <h1>From first ask<br /> to <em>clear scope.</em></h1>
                    <p>Turn a client request into a project brief. See what’s confirmed and what you still need to ask.</p>
                    <div className="hero-actions">
                        <Link to="/dashboard?new=brief" className="hero-button hero-button-primary">Generate a brief <Icon name="arrow-right" /></Link>
                        <Link to="/projects" className="hero-button hero-button-outline">Your projects <Icon name="arrow-up-right" /></Link>
                        <Link to="/login#try-as-guest" state={{ returnTo: "/dashboard?new=brief" }}
                            className="hero-button hero-button-outline">Try as guest</Link>
                    </div>
                    <div className="home-example-actions">
                        <ProjectPicker label="Try an example" options={exampleBriefs} value={example.slug} onChange={onExampleChange} />
                        <Link className="text-link" to={examplePath(example)}>View completed example <Icon name="arrow-up-right" /></Link>
                    </div>
                </div>
                <div className="home-collage">
                    <div className="home-message" id="source-request" data-brief-source>
                        <span className="field-label"><Icon name="chat-left-quote" /> Client message{collected && <span className="home-source-mark"> · Added to brief</span>}</span>
                        <p>“{example.original_request}”</p>
                    </div>
                    <div className="home-margin-note" aria-hidden="true">
                        <Icon name="arrow-up-left" />
                        <span>What needs a follow-up?</span>
                    </div>
                    <div className="home-scrap" aria-hidden="true">
                        <span className="field-label"><Icon name="check2" /> Confirmed</span>
                        <strong>{example.confirmed_requirements.at(-1).requirement}</strong>
                    </div>
                </div>
                <a className="home-scroll-link" href="#about">
                    <span className="home-scroll-icon"><Icon name="arrow-down" /></span>
                    See how it comes together
                </a>
            </div>
        </section>
    );
}

function getChapters(example) {
    const chapters = [
        {
            kind: "confirmed", icon: "check2", title: "Confirmed scope",
            heading: "Keep what’s explicit.",
            description: "These requirements are backed by the client’s own words.",
            notes: example.confirmed_requirements.map(({ requirement, source_quote }) => [requirement, `“${source_quote}”`]),
        },
        {
            kind: "unclear", icon: "question-lg", title: "Needs clarification",
            heading: "Mark what’s unclear.",
            description: "These phrases need a shared definition before the work can be scoped.",
            notes: example.unclear_wording.map(({ quote, reason }) => [`“${quote}”`, reason]),
        },
        {
            kind: "missing", icon: "dash-lg", title: "Missing decisions",
            heading: "Find what’s missing.",
            description: "These decisions are still open. Carry them into the brief for follow-up.",
            notes: example.missing_decisions.map(({ topic, description }) => [topic, description]),
        },
    ];
    let firstCard = 1;
    for (const chapter of chapters) {
        chapter.firstCard = firstCard;
        firstCard += chapter.notes.length;
    }
    return chapters;
}

function scrollProgress(line, position, distance) {
    return Math.max(0, Math.min(1, (line + distance - position) / distance));
}

function easeScroll(progress) {
    return progress * progress * (3 - 2 * progress);
}

function centerBrief(brief, progress, viewportHeight, scale, reduced) {
    const eased = reduced ? Number(progress === 1) : easeScroll(progress);
    brief.style.setProperty("--brief-center", eased);
    const dock = brief.parentElement;
    const journey = dock.offsetParent;
    const parkedWidth = dock.clientWidth;
    const readingWidth = Math.max(parkedWidth, Math.min(850, journey.clientWidth - 32));
    const growth = (readingWidth - parkedWidth) * eased;
    brief.style.setProperty("--brief-grow", `${growth}px`);
    const parkedCenter = dock.offsetLeft + parkedWidth / 2;
    const x = (journey.clientWidth / 2 - parkedCenter) * eased - growth / 2;
    brief.style.setProperty("--brief-shift-x", `${x}px`);
    const parkedTop = parseFloat(getComputedStyle(dock).getPropertyValue("--brief-parked-top"));
    const centerTop = (viewportHeight / scale - brief.offsetHeight) / 2;
    return parkedTop + Math.max(0, centerTop - parkedTop) * eased;
}

function readBriefWithPage({ brief, body, end, faq, offset, scale, complete, pinTop, reduced }) {
    const dock = brief.parentElement;
    const landingInset = Math.max(0, end.getBoundingClientRect().top / scale + offset);
    end.style.scrollMarginTop = `${landingInset}px`;
    end.dataset.readingStart = Math.ceil(window.scrollY - offset * scale);
    if (!complete) {
        faq.style.setProperty("--faq-reveal", reduced ? 1 : 0);
        dock.style.setProperty("--brief-dock-top", `${pinTop}px`);
        end.style.removeProperty("--brief-reading-space");
        return;
    }

    const overflow = Math.max(0, body.scrollHeight - body.clientHeight);
    const pastEnd = Math.max(0, offset - overflow);
    faq.style.setProperty("--faq-reveal", reduced ? 1 : easeScroll(Math.min(1, pastEnd / 164)));
    const releaseLength = reduced ? 0 : 96;
    const clearance = 30;
    // Ease from standing still to the page’s scroll speed. Reserve the same
    // space in the page layout so the dock never overlaps the next section.
    const releaseDistance = !releaseLength ? 0 : pastEnd < releaseLength
        ? pastEnd ** 2 / (2 * releaseLength)
        : pastEnd - releaseLength / 2;
    const space = Math.max(0, pinTop + brief.offsetHeight + overflow + releaseLength / 2 + clearance - landingInset);
    end.style.setProperty("--brief-reading-space", `${space}px`);
    dock.style.setProperty("--brief-dock-top", `${pinTop - releaseDistance}px`);
    body.scrollTop = Math.max(0, Math.min(offset, overflow));
}

function drawTransfer(transfer, origin, target, progress, scale) {
    const start = origin.getBoundingClientRect();
    const end = target.getBoundingClientRect();
    const eased = easeScroll(progress);
    const startX = start.left + start.width / 2;
    const endX = end.left + end.width / 2;
    const startY = start.top + start.height / 2;
    const endY = end.top + end.height / 2;
    const arc = Math.sin(Math.PI * eased) * Math.min(32, Math.abs(startX - endX) * 0.1);
    const x = (startX + (endX - startX) * eased) / scale;
    const y = (startY + (endY - startY) * eased - arc) / scale;
    const landedScale = Math.min(0.92, end.width / start.width);
    transfer.style.width = `${origin.offsetWidth}px`;
    transfer.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${1 - eased * (1 - landedScale)})`;
    transfer.style.opacity = Math.min(1, (1 - progress) * 8);
}

function cardCenterOffset(origin, anchor, scale) {
    if (origin === anchor) return origin.getBoundingClientRect().height / 2;
    const rowTop = origin.offsetTop;
    const stagger = origin.previousElementSibling?.offsetTop === rowTop ? 24 : 0;
    return (rowTop + origin.offsetHeight / 2) * scale + stagger;
}

function clearSourceHeading(header, marker, landingLine, distance, viewportHeight, scale, reduced) {
    const clearLine = landingLine + (reduced ? 0 : distance * 0.88);
    const bottomAtCrossing = header.getBoundingClientRect().bottom - marker + clearLine;
    const lift = Math.max(0, bottomAtCrossing + 12) / scale;
    const progress = scrollProgress(clearLine, marker, viewportHeight * 0.36);
    const eased = reduced ? Number(marker <= clearLine) : easeScroll(progress);
    header.style.setProperty("--heading-lift", `${lift * eased}px`);
}

function useCollectedCards(mainRef, exampleSlug) {
    const [collected, setCollected] = useState([]);

    useEffect(() => {
        const main = mainRef.current;
        const sources = Array.from(main.querySelectorAll("[data-brief-source]"));
        const groups = sources.map((source) => {
            const list = source.querySelector(".home-chapter-notes");
            return { anchor: list ?? source, cards: list ? Array.from(list.children) : [source] };
        });
        const finalHeading = sources.at(-1).querySelector("header");
        const brief = main.querySelector(".home-document");
        const body = brief.querySelector(".home-document-body");
        const end = main.querySelector("#brief-document");
        const faq = main.querySelector("#faq");
        const targets = Array.from(body.querySelectorAll("[data-document-target]"));
        const layer = main.querySelector(".home-flight-layer");
        const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
        const flights = new Map();
        let frame = 0;

        function update() {
            frame = 0;
            const viewport = document.documentElement;
            const viewportHeight = viewport.clientHeight;
            const distance = Math.min(250, viewportHeight * 0.28);
            const launchLine = viewportHeight * 0.5;
            const landingLine = launchLine - distance;
            const reduced = motion.matches;
            const scale = parseFloat(getComputedStyle(viewport).zoom) || 1;
            const cards = groups.flatMap(({ anchor, cards }) => {
                const anchorTop = anchor.getBoundingClientRect().top;
                return cards.map((origin) => {
                    const marker = anchorTop + cardCenterOffset(origin, anchor, scale);
                    return { origin, marker, progress: scrollProgress(landingLine, marker, distance) };
                });
            });

            const gradientProgress = reduced ? 0 : cards.reduce((sum, { progress }) => sum + easeScroll(progress), 0) / cards.length;
            const gradientFlight = reduced ? 0 : Math.max(0, ...cards.map(({ progress }) => 4 * progress * (1 - progress)));
            main.style.setProperty("--brief-gradient-progress", gradientProgress);
            main.style.setProperty("--brief-gradient-flight", gradientFlight);

            const landed = cards.map(({ progress }) => progress === 1);
            setCollected((current) => current.length === landed.length && current.every((value, index) => value === landed[index]) ? current : landed);
            // Start centering during the final flight and finish at its landing line.
            const finalMarker = Math.max(...cards.map(({ marker }) => marker));
            clearSourceHeading(finalHeading, finalMarker, landingLine, distance, viewportHeight, scale, reduced);
            const centerProgress = scrollProgress(landingLine, finalMarker, distance * 0.88);
            const pinTop = centerBrief(brief, centerProgress, viewportHeight, scale, reduced);
            readBriefWithPage({
                brief, body, end, faq, offset: (landingLine - finalMarker) / scale,
                scale, complete: landed.every(Boolean), pinTop, reduced,
            });

            const activeIndex = reduced ? -1 : cards.findIndex(({ progress }) => progress > 0 && progress < 1);
            if (activeIndex >= 0) {
                const target = targets[activeIndex];
                const panel = body.getBoundingClientRect();
                const destination = target.getBoundingClientRect();
                if (destination.top < panel.top || destination.bottom > panel.bottom) {
                    body.scrollTop += (destination.top - panel.top) / scale - 8;
                }
            }

            cards.forEach(({ origin, progress }, index) => {
                const moving = !reduced && progress > 0 && progress < 1;
                origin.toggleAttribute("data-in-flight", moving);
                origin.dataset.transferred = progress === 1;
                let transfer = flights.get(origin);
                if (!moving) {
                    transfer?.remove();
                    flights.delete(origin);
                    return;
                }

                if (!transfer) {
                    transfer = document.createElement("div");
                    transfer.className = "home-note-transfer";
                    const copy = origin.cloneNode(true);
                    copy.removeAttribute("id");
                    copy.removeAttribute("data-brief-source");
                    copy.removeAttribute("data-in-flight");
                    copy.removeAttribute("data-transferred");
                    copy.style.margin = "0";
                    const style = getComputedStyle(origin);
                    for (const name of ["--chapter-edge", "--chapter-fill", "--chapter-ink", "--home-margin-ink", "--sheet", "--red"]) {
                        copy.style.setProperty(name, style.getPropertyValue(name));
                    }
                    transfer.append(copy);
                    layer.append(transfer);
                    flights.set(origin, transfer);
                }
                transfer.style.setProperty("--flight-rotation", origin.matches("li")
                    ? `calc(${getComputedStyle(origin).getPropertyValue("--note-angle")} * ${1 - progress})`
                    : `${-4 * (1 - progress)}deg`);
                drawTransfer(transfer, origin, targets[index], progress, scale);
            });
        }

        function scheduleUpdate() {
            if (!frame) frame = requestAnimationFrame(update);
        }

        const observer = new ResizeObserver(scheduleUpdate);
        observer.observe(main);
        observer.observe(brief);
        observer.observe(body.firstElementChild);
        sources.forEach((source) => observer.observe(source));
        groups.forEach(({ anchor }) => observer.observe(anchor));
        window.addEventListener("scroll", scheduleUpdate, { passive: true });
        window.addEventListener("resize", scheduleUpdate);
        motion.addEventListener("change", scheduleUpdate);
        scheduleUpdate();

        return () => {
            cancelAnimationFrame(frame);
            observer.disconnect();
            window.removeEventListener("scroll", scheduleUpdate);
            window.removeEventListener("resize", scheduleUpdate);
            motion.removeEventListener("change", scheduleUpdate);
            finalHeading.style.removeProperty("--heading-lift");
            faq.style.removeProperty("--faq-reveal");
            groups.flatMap(({ cards }) => cards).forEach((origin) => {
                delete origin.dataset.inFlight;
                delete origin.dataset.transferred;
            });
            main.style.removeProperty("--brief-gradient-progress");
            main.style.removeProperty("--brief-gradient-flight");
            layer.replaceChildren();
        };
    }, [mainRef, exampleSlug]);

    return collected;
}

function jumpToBrief(event) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const top = Number(document.getElementById("brief-document")?.dataset.readingStart);
    if (!Number.isFinite(top)) return;
    event.preventDefault();
    window.scrollTo({ top, behavior: "instant" });
}

function ProjectBrief({ example, chapters, collected }) {
    const total = 1 + chapters.reduce((sum, chapter) => sum + chapter.notes.length, 0);
    const count = collected.filter(Boolean).length;
    const complete = count === total;
    return (
        <div className="home-document-dock">
            <article className="home-document" aria-labelledby="example-title">
                <header className="home-document-heading">
                    <span className="field-label"><Icon name="file-earmark-text" /> Project brief</span>
                    <h2 id="example-title">{example.title}</h2>
                    <div className="home-document-progress">
                        <progress value={count} max={total} aria-label="Cards added to brief" />
                        <span role="status">{complete ? "Brief assembled" : `${count} of ${total} added`}</span>
                    </div>
                </header>
                <div className="home-document-body" tabIndex={0} aria-label="Brief contents">
                    <div className="home-document-content">
                        <section className="home-document-section" data-placed={Boolean(collected[0])}>
                            <h3><Icon name="chat-left-quote" /> Original request</h3>
                            <div className="home-document-slot" data-document-target data-landed={Boolean(collected[0])}>
                                {collected[0] && <blockquote>“{example.original_request}”</blockquote>}
                            </div>
                        </section>
                        {chapters.map(({ icon, kind, title, notes, firstCard }) => {
                            return (
                                <section className={`home-document-section home-chapter-${kind}`} key={kind} data-placed={notes.some((_, index) => collected[firstCard + index])}>
                                    <h3><Icon name={icon} /> {title}</h3>
                                    <dl>
                                        {notes.map(([label, detail], index) => (
                                            <div className="home-document-slot" data-document-target data-landed={Boolean(collected[firstCard + index])} key={label}>
                                                {collected[firstCard + index] && <><dt>{label}</dt><dd>{detail}</dd></>}
                                            </div>
                                        ))}
                                    </dl>
                                </section>
                            );
                        })}
                    </div>
                </div>
                <footer className="home-document-actions">
                    {complete ? (
                        <>
                            <a href="#brief-document" onClick={jumpToBrief}>Read from top</a>
                            <Link to={examplePath(example)}>Open full example <Icon name="arrow-up-right" /></Link>
                        </>
                    ) : null}
                </footer>
            </article>
        </div>
    );
}

function BriefStory({ example, onExampleChange, collected }) {
    const chapters = getChapters(example);

    return (
        <div className="home-journey page-width">
            <div className="home-sources">
                <HomeHero example={example} onExampleChange={onExampleChange} collected={collected[0]} />
                <section className="home-demo" id="about" aria-labelledby="demo-title">
                    <header className="home-demo-heading">
                        <h2 id="demo-title">A brief takes shape.</h2>
                        <p>Follow the cards from the client’s request into the project brief.</p>
                    </header>
                    {chapters.map(({ kind, icon, title, heading, description, notes, firstCard }) => {
                        const sectionComplete = notes.every((_, index) => collected[firstCard + index]);
                        return (
                            <article className={`home-chapter home-chapter-${kind}`} id={`source-${kind}`} data-brief-source key={kind}>
                                <header>
                                    <div className="home-chapter-copy">
                                        <span className="field-label"><Icon name={icon} /> {title}</span>
                                        <h3>{heading}</h3>
                                        <p>{description}</p>
                                    </div>
                                </header>
                                <ul className="home-chapter-notes">
                                    {notes.map(([label, detail]) => <li key={label}><strong>{label}</strong><p>{detail}</p></li>)}
                                </ul>
                                {kind !== "missing" && (
                                    <div className="home-chapter-status">
                                        {sectionComplete && <span><Icon name="check2" /> Added to brief</span>}
                                    </div>
                                )}
                            </article>
                        );
                    })}
                </section>
                <div className="home-brief-end" id="brief-document" />
            </div>
            <ProjectBrief example={example} chapters={chapters} collected={collected} />
        </div>
    );
}

function HomeFaq() {
    const [openIndex, setOpenIndex] = useState(null);

    return (
        <section className="home-faq page-width" id="faq" aria-labelledby="faq-title">
            <h2 id="faq-title">Frequently asked questions</h2>
            <div className="faq-copy">
                {faqs.map(({ question, answer }, index) => {
                    const open = openIndex === index;
                    const answerId = `faq-answer-${index}`;

                    return (
                        <div className="home-faq-item" data-open={open} key={question}>
                            <h3>
                                <button type="button" aria-expanded={open} aria-controls={answerId}
                                    onClick={() => setOpenIndex(open ? null : index)}>
                                    {question}
                                    <Icon name="chevron-down" />
                                </button>
                            </h3>
                            <div className="home-faq-answer" id={answerId} aria-hidden={!open}>
                                <div><p>{answer}</p></div>
                            </div>
                        </div>
                    );
                })}
            </div>
        </section>
    );
}

function HomeFeedback() {
    const dialog = useRef(null);

    function openDraft(event) {
        event.preventDefault();
        const form = event.currentTarget;
        const message = new FormData(form).get("feedback").trim();
        if (!message) {
            form.elements.feedback.setCustomValidity("Enter your feedback before opening an email draft.");
            form.elements.feedback.reportValidity();
            return;
        }

        const subject = encodeURIComponent("BriefReady feedback");
        window.location.href = `mailto:feedback@briefready.app?subject=${subject}&body=${encodeURIComponent(message)}`;
    }

    return (
        <>
            <button className="home-feedback-trigger" type="button" aria-haspopup="dialog" aria-controls="home-feedback-dialog"
                onClick={(event) => showDialogFrom(dialog.current, event.currentTarget)}>
                Send feedback <Icon name="chat-left-text" />
            </button>
            <dialog ref={dialog} id="home-feedback-dialog" className="project-document-dialog home-feedback-dialog"
                aria-labelledby="home-feedback-title" aria-describedby="home-feedback-description" {...dialogDismissal()}>
                <form onSubmit={openDraft}>
                    <h2 id="home-feedback-title">Send feedback</h2>
                    <p id="home-feedback-description">Tell us what’s working or what could be better. We’ll open an email draft with your feedback.</p>
                    <label htmlFor="home-feedback-message">Your feedback</label>
                    <textarea id="home-feedback-message" name="feedback" rows={5} maxLength={1000} required
                        onChange={(event) => event.currentTarget.setCustomValidity("")} />
                    <div className="brief-actions">
                        <button className="button button-secondary" type="button" onClick={() => closePopup(dialog.current)}>Close</button>
                        <button className="button button-primary" type="submit">Open email draft</button>
                    </div>
                </form>
            </dialog>
        </>
    );
}

export default function Home() {
    const mainRef = useRef(null);
    const [exampleSlug, setExampleSlug] = useState(exampleBriefs[0].slug);
    const collected = useCollectedCards(mainRef, exampleSlug);
    const example = exampleBriefs.find(({ slug }) => slug === exampleSlug) ?? exampleBriefs[0];

    return (
        <div className="site-page briefready-home">
            <SiteNav />
            <main id="home" ref={mainRef}>
                <BriefStory example={example} onExampleChange={setExampleSlug} collected={collected} />
                <div className="home-flight-layer" aria-hidden="true" />
                <HomeFaq />
            </main>
            <footer className="site-footer page-width" id="feedback"><Brand /><HomeFeedback /><small>© 2026 BriefReady</small></footer>
        </div>
    );
}
