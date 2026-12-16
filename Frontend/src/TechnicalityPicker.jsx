import { useEffect, useId, useRef, useState } from "react";
import { technicalExperience } from "./intakePreferences";

const options = Object.entries(technicalExperience);
const placeholder = "Select technicality";
const holdDelay = 400;
const dragThreshold = 10;
const compactPicker = "(max-width: 760px)";

export default function TechnicalityPicker({ value, onChange, disabled }) {
    const labelId = useId();
    const menuId = useId();
    const button = useRef(null);
    const menu = useRef(null);
    const picker = useRef(null);
    const press = useRef(null);
    const suppressClick = useRef(false);
    const [open, setOpen] = useState(false);
    const [dragging, setDragging] = useState(false);
    const [active, setActive] = useState(null);
    const [previousValue, setPreviousValue] = useState(null);
    const [menuRoom, setMenuRoom] = useState(150);
    const [horizontal, setHorizontal] = useState(false);
    const expanded = open && !disabled;
    const roll = previousValue === null ? undefined
        : options.findIndex(([level]) => level === value) > options.findIndex(([level]) => level === previousValue) ? "up" : "down";

    useEffect(() => () => window.clearTimeout(press.current?.timer), []);

    useEffect(() => {
        if (!expanded) return;

        function dismissOutside(event) {
            if (!picker.current?.contains(event.target)) setOpen(false);
        }

        document.addEventListener("pointerdown", dismissOutside);
        return () => document.removeEventListener("pointerdown", dismissOutside);
    }, [expanded]);

    function openPicker(initial = value || null) {
        const trigger = button.current;
        const compact = window.matchMedia(compactPicker).matches;
        trigger.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
        setHorizontal(compact);
        if (!compact) {
            const viewport = window.visualViewport;
            const bottom = (viewport?.offsetTop ?? 0) + (viewport?.height ?? window.innerHeight);
            const bounds = trigger.getBoundingClientRect();
            const scale = bounds.height / trigger.offsetHeight || 1;
            setMenuRoom(Math.max(52, (bottom - bounds.bottom) / scale - 12));
        }
        setActive(initial);
        setOpen(true);
        trigger.focus({ preventScroll: true });
    }

    function choose(level) {
        if (disabled) return;
        if (level && level !== value) {
            if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) setPreviousValue(value);
            onChange(level);
        }
        setOpen(false);
    }

    function handleClick() {
        if (suppressClick.current) {
            suppressClick.current = false;
            return;
        }
        if (expanded) setOpen(false);
        else openPicker();
    }

    function handleKeyDown(event) {
        suppressClick.current = false;
        const compact = window.matchMedia(compactPicker).matches;
        const key = compact && event.key === "ArrowRight" ? "ArrowDown"
            : compact && event.key === "ArrowLeft" ? "ArrowUp" : event.key;

        if (key === "Tab" || key === "Escape") {
            if (key === "Escape" && expanded) event.preventDefault();
            setOpen(false);
            return;
        }

        if (expanded && (key === " " || key === "Enter")) {
            event.preventDefault();
            if (!event.repeat) choose(active);
            return;
        }

        if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(key)) return;
        event.preventDefault();
        const currentIndex = options.findIndex(([level]) => level === (active ?? value));
        const index = key === "Home" || (currentIndex < 0 && key === "ArrowDown") ? 0
            : key === "End" || currentIndex < 0 ? options.length - 1
            : (currentIndex + (key === "ArrowDown" ? 1 : -1) + options.length) % options.length;
        const [level] = options[index];
        if (!expanded) openPicker(key === "Home" || key === "End" || !value ? level : value);
        else {
            setActive(level);
            const list = menu.current;
            const item = list.children[index];
            if (item.offsetTop < list.scrollTop) list.scrollTop = item.offsetTop;
            else if (item.offsetTop + item.offsetHeight > list.scrollTop + list.clientHeight) {
                list.scrollTop = item.offsetTop + item.offsetHeight - list.clientHeight;
            }
        }
    }

    function levelAt(event, contact) {
        const { clientX, clientY } = event;
        const list = menu.current;
        const item = document.elementFromPoint(clientX, clientY)?.closest("[data-technical-level]");
        if (item && list.contains(item)) return item.dataset.technicalLevel;
        if (!contact.horizontal || Math.abs(clientX - contact.x) < dragThreshold || Math.abs(clientY - contact.y) > 32) {
            return null;
        }

        // The row sits above the trigger, so a level can be reached by sliding along the trigger's height.
        for (const option of list.children) {
            const { left, right } = option.getBoundingClientRect();
            if (clientX >= left && clientX < right) return option.dataset.technicalLevel;
        }
        return null;
    }

    function handlePointerDown(event) {
        if (!event.isPrimary) return;
        suppressClick.current = false;
        if (event.pointerType !== "touch" || disabled) return;

        event.currentTarget.setPointerCapture(event.pointerId);
        const contact = { id: event.pointerId, x: event.clientX, y: event.clientY, dragging: false };
        contact.timer = window.setTimeout(() => {
            contact.dragging = true;
            contact.horizontal = window.matchMedia(compactPicker).matches;
            suppressClick.current = true;
            setDragging(true);
            openPicker(null);
        }, holdDelay);
        press.current = contact;
    }

    function handlePointerMove(event) {
        const contact = press.current;
        if (contact?.id !== event.pointerId) return;
        if (contact.dragging) {
            setActive(levelAt(event, contact));
        } else if (Math.hypot(event.clientX - contact.x, event.clientY - contact.y) > dragThreshold) {
            window.clearTimeout(contact.timer);
            press.current = null;
            suppressClick.current = true;
        }
    }

    function endPress(event) {
        const contact = press.current;
        if (contact?.id !== event.pointerId) return;
        window.clearTimeout(contact.timer);
        press.current = null;
        if (contact.dragging) {
            setDragging(false);
            choose(event.type === "pointerup" ? levelAt(event, contact) : null);
        }
    }

    return (
        <div className="new-brief-level-picker" ref={picker} data-open={expanded}
            data-dragging={expanded && dragging}
            style={{ "--technicality-menu-room": `${menuRoom}px` }}
            onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
            <span id={labelId} className="visually-hidden">{placeholder}</span>
            <button ref={button} id="technical-level" className="new-brief-level-trigger" type="button" role="combobox"
                aria-labelledby={value ? `${labelId} ${menuId}-value` : labelId} aria-expanded={expanded} aria-controls={menuId}
                aria-activedescendant={expanded && active ? `${menuId}-${active}` : undefined}
                disabled={disabled} onClick={handleClick} onKeyDown={handleKeyDown}
                onPointerDown={handlePointerDown} onPointerMove={handlePointerMove} onPointerUp={endPress}
                onPointerCancel={endPress} onLostPointerCapture={endPress}
                onContextMenu={(event) => { if (press.current || suppressClick.current) event.preventDefault(); }}>
                <span className="new-brief-level-value" data-roll={roll}>
                    <span key={value} id={`${menuId}-value`} className="new-brief-level-current" onAnimationEnd={() => setPreviousValue(null)}>
                        {technicalExperience[value]?.label ?? placeholder}
                    </span>
                    {previousValue !== null && (
                        <span className="new-brief-level-outgoing" aria-hidden="true" key={previousValue}>
                            {technicalExperience[previousValue]?.label ?? placeholder}
                        </span>
                    )}
                </span>
                <i className="bi bi-chevron-down" aria-hidden="true" />
            </button>
            <ul ref={menu} id={menuId} className="new-brief-level-menu" role="listbox" aria-labelledby={labelId}
                aria-orientation={horizontal ? "horizontal" : "vertical"} inert={!expanded}>
                {options.map(([level, { label }]) => (
                    <li key={level} id={`${menuId}-${level}`} role="option" aria-selected={level === value}
                        data-technical-level={level} data-active={(dragging ? active ?? value : active) === level}
                        onMouseDown={(event) => event.preventDefault()}
                        onPointerMove={(event) => { if (event.pointerType === "mouse") setActive(level); }}
                        onClick={() => choose(level)}>
                        <span>{label}</span>{level === value && <i className="bi bi-check2" aria-hidden="true" />}
                    </li>
                ))}
            </ul>
        </div>
    );
}
