import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "./authContext";
import "./GuidedTour.css";

const steps = [
    {
        title: "Welcome to BriefReady",
        text: "Take a quick look around. You can use the page during the tour and restart the tour from your Profile.",
        target: ".sidebar-primary, .site-nav",
    },
    {
        title: "Review a brief",
        text: "This example brief shows how to track deliverables in Checklist and review questions in Open decisions.",
        path: "/dashboard?example=e-commerce",
        target: '[aria-label="Project brief navigation"], .dashboard-heading',
    },
    {
        title: "Find your projects",
        text: "Try searching for a project or switching between grid and list views.",
        path: "/projects",
        target: ".library-header-actions",
    },
    {
        title: "Coordinate in Desk",
        text: "Choose a project to see its developers, tasks, and history. Use the floating Messages button to open the conversation.",
        path: "/dashboard/desk",
        target: ".desk-header .home-example-picker, .desk-header",
    },
    {
        title: "Make your profile yours",
        text: "Use the pencil beside your name to edit it, or update your username and contact details below.",
        path: "/profile",
        target: ".profile-card-header",
    },
    {
        title: "Start your first brief",
        text: "Pick a technical level and enter a request. You can try Use an example to fill the editor, then finish the tour and keep working here.",
        path: "/dashboard?new=brief",
        target: "#workspace-new-brief .new-brief-composer",
    },
];

export const startTourEvent = "briefready:start-tour";

export default function GuidedTour() {
    const { user } = useAuth();
    if (!user) return null;
    const account = user.id ?? user.email;
    return <AccountTour key={account} />;
}

function AccountTour() {
    const location = useLocation();
    const navigate = useNavigate();
    const [index, setIndex] = useState(null);
    const heading = useRef(null);
    const panel = useRef(null);
    const spotlight = useRef(null);
    const startingPage = useRef(null);
    const step = index === null ? null : steps[index];

    useEffect(() => {
        function start() {
            startingPage.current = location.pathname + location.search + location.hash;
            setIndex(0);
        }

        window.addEventListener(startTourEvent, start);
        if (location.state?.startNewAccountTour && !startingPage.current) {
            start();
            const remainingState = { ...location.state };
            delete remainingState.startNewAccountTour;
            navigate(startingPage.current, { replace: true, state: remainingState });
        }

        return () => window.removeEventListener(startTourEvent, start);
    }, [location, navigate]);

    useEffect(() => {
        if (!step) return;
        heading.current?.focus({ preventScroll: true });

        let target = null;
        let frame = 0;

        function update() {
            frame = 0;
            const nextTarget = step.target.split(",").flatMap((selector) => [...document.querySelectorAll(selector)])
                .find((element) => element.getClientRects().length > 0);

            if (nextTarget !== target) {
                if (target) resizeObserver.unobserve(target);
                target?.removeAttribute("data-tour-highlight");
                target = nextTarget ?? null;
                target?.setAttribute("data-tour-highlight", "");
                if (target) {
                    resizeObserver.observe(target);
                    target.scrollIntoView({ block: "nearest", inline: "nearest" });
                }
            }

            const bounds = target?.getBoundingClientRect();
            const viewportWidth = window.innerWidth;
            const viewportHeight = window.innerHeight;
            const zoom = parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
            const card = panel.current;
            const shade = spotlight.current;
            if (!card || !shade) return;

            const isOnScreen = bounds && bounds.bottom > 0 && bounds.top < viewportHeight &&
                bounds.right > 0 && bounds.left < viewportWidth;
            shade.hidden = !isOnScreen;
            if (!isOnScreen) {
                card.style.removeProperty("top");
                card.style.removeProperty("left");
                return;
            }

            const gutter = 12;
            const gap = 14;
            const left = Math.max(0, bounds.left - 5);
            const right = Math.min(viewportWidth, bounds.right + 5);
            const top = Math.max(0, bounds.top - 5);
            const bottom = Math.min(viewportHeight, bounds.bottom + 5);
            Object.assign(shade.style, {
                left: `${left / zoom}px`, top: `${top / zoom}px`,
                width: `${(right - left) / zoom}px`, height: `${(bottom - top) / zoom}px`,
            });

            const { width, height } = card.getBoundingClientRect();
            const clamp = (value, size, available) => Math.max(gutter, Math.min(value, available - size - gutter));
            let x = clamp(left, width, viewportWidth);
            let y = bottom + gap;

            if (right + gap + width <= viewportWidth - gutter) {
                x = right + gap;
                y = top;
            } else if (left - gap - width >= gutter) {
                x = left - gap - width;
                y = top;
            } else if (y + height > viewportHeight - gutter &&
                (top - gap >= height + gutter || top > viewportHeight - bottom)) {
                y = top - gap - height;
            }

            card.style.left = `${clamp(x, width, viewportWidth) / zoom}px`;
            card.style.top = `${clamp(y, height, viewportHeight) / zoom}px`;
        }

        function scheduleUpdate() {
            if (!frame) frame = requestAnimationFrame(update);
        }

        const observer = new MutationObserver(scheduleUpdate);
        observer.observe(document.getElementById("root"), { childList: true, subtree: true });
        const resizeObserver = new ResizeObserver(scheduleUpdate);
        if (panel.current) resizeObserver.observe(panel.current);
        window.addEventListener("scroll", scheduleUpdate, { passive: true, capture: true });
        window.addEventListener("resize", scheduleUpdate);
        scheduleUpdate();

        return () => {
            observer.disconnect();
            resizeObserver.disconnect();
            window.removeEventListener("scroll", scheduleUpdate, true);
            window.removeEventListener("resize", scheduleUpdate);
            cancelAnimationFrame(frame);
            target?.removeAttribute("data-tour-highlight");
        };
    }, [step, location.pathname, location.search]);

    function finish() {
        setIndex(null);
    }

    function move(nextIndex) {
        const path = steps[nextIndex].path ?? startingPage.current;
        if (path && path !== location.pathname + location.search + location.hash) navigate(path);
        setIndex(nextIndex);
    }

    if (!step) return null;

    return createPortal(
        <>
        <div ref={spotlight} className="guided-tour-spotlight" aria-hidden="true" hidden />
        <section ref={panel} className="guided-tour" role="dialog"
            aria-labelledby="guided-tour-title" aria-describedby="guided-tour-description"
            onKeyDown={(event) => {
                if (event.key === "Escape") {
                    event.preventDefault();
                    finish();
                }
            }}>
            <header>
                <span>Step {index + 1} of {steps.length}</span>
                <button className="icon-button" type="button" aria-label="Close tour" onClick={finish}>
                    <i className="bi bi-x-lg" aria-hidden="true" />
                </button>
            </header>
            <h2 id="guided-tour-title" ref={heading} tabIndex={-1}>{step.title}</h2>
            <p id="guided-tour-description">{step.text}</p>
            <div className="guided-tour-actions">
                <button type="button" className="button button-quiet" onClick={finish}>Skip tour</button>
                {index > 0 && <button type="button" className="button button-secondary" onClick={() => move(index - 1)}>Back</button>}
                <button type="button" className="button button-primary"
                    onClick={index === steps.length - 1 ? finish : () => move(index + 1)}>
                    {index === steps.length - 1 ? "Finish" : "Next"}
                </button>
            </div>
        </section>
        </>,
        document.body,
    );
}
