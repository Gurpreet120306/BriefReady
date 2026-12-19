import { useEffect, useId, useRef, useState } from "react";
import "./ProjectPicker.css";

function Icon({ name }) {
    return <i className={`bi bi-${name}`} aria-hidden="true" />;
}

export default function ProjectPicker({
    label, options, value, onChange, footer, compact = false, icon = "file-earmark-text", triggerText, disabled = false, animateValue = false,
}) {
    const id = useId();
    const trigger = useRef(null);
    const menu = useRef(null);
    const picker = useRef(null);
    const [open, setOpen] = useState(false);
    const [activeIndex, setActiveIndex] = useState(0);
    const [placement, setPlacement] = useState({ above: false, room: 224 });

    useEffect(() => {
        if (!open) return;

        menu.current.focus({ preventScroll: true });

        function dismissOutside(event) {
            if (!picker.current.contains(event.target)) setOpen(false);
        }

        document.addEventListener("pointerdown", dismissOutside);
        return () => document.removeEventListener("pointerdown", dismissOutside);
    }, [open]);

    useEffect(() => {
        if (!open || !options.length) return;

        const list = menu.current;
        const active = list.children[activeIndex];
        if (!active) return;
        if (active.offsetTop < list.scrollTop) {
            list.scrollTop = active.offsetTop;
        } else if (active.offsetTop + active.offsetHeight > list.scrollTop + list.clientHeight) {
            list.scrollTop = active.offsetTop + active.offsetHeight - list.clientHeight;
        }
    }, [activeIndex, open, options.length]);

    function openPicker() {
        const button = trigger.current;
        const bounds = button.getBoundingClientRect();
        const scale = bounds.height / button.offsetHeight;
        const aboveRoom = bounds.top;
        const belowRoom = window.innerHeight - bounds.bottom;
        const above = belowRoom < 224 * scale && aboveRoom > belowRoom;

        setPlacement({ above, room: Math.max(footer ? 128 : 44, (above ? aboveRoom : belowRoom) / scale - 16) });
        setActiveIndex(Math.max(0, options.findIndex(({ slug }) => slug === value)));
        setOpen(true);
    }

    function closePicker() {
        setOpen(false);
        trigger.current.focus({ preventScroll: true });
    }

    function chooseExample(index) {
        closePicker();
        onChange(options[index].slug);
    }

    function navigateOptions(event) {
        if (!options.length && !["Escape", "Tab"].includes(event.key)) return;
        const last = options.length - 1;
        switch (event.key) {
            case "ArrowDown":
                setActiveIndex((index) => (index + 1) % options.length);
                break;
            case "ArrowUp":
                setActiveIndex((index) => (index + last) % options.length);
                break;
            case "Home":
                setActiveIndex(0);
                break;
            case "End":
                setActiveIndex(last);
                break;
            case "Enter":
            case " ":
                chooseExample(activeIndex);
                break;
            case "Escape":
                closePicker();
                break;
            case "Tab":
                if (!footer || event.shiftKey) closePicker();
                return;
            default:
                return;
        }
        event.preventDefault();
    }

    return (
        <div className="home-example-picker" ref={picker} data-open={open} data-above={placement.above}
            style={{ "--example-room": `${placement.room}px` }}
            onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
            }}
            onKeyDown={(event) => {
                if (open && event.key === "Escape" && !event.defaultPrevented) {
                    event.preventDefault();
                    closePicker();
                }
            }}>
            <span className={compact ? "visually-hidden" : "field-label"} id={`${id}-label`}>{label}</span>
            <button type="button" className="home-example-trigger" ref={trigger} disabled={disabled}
                aria-labelledby={`${id}-label ${id}-value`} aria-haspopup="listbox"
                aria-expanded={open} aria-controls={`${id}-options`}
                onClick={open ? closePicker : openPicker}
                onKeyDown={(event) => {
                    if (!open && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
                        event.preventDefault();
                        openPicker();
                    }
                }}>
                {icon && <Icon name={icon} />}
                <span key={animateValue ? value : undefined} id={`${id}-value`} hidden={triggerText === ""}
                    className={animateValue ? "home-example-change" : undefined}>
                    {triggerText ?? (options.find(({ slug }) => slug === value)?.title || "Choose a project")}
                </span>
                <Icon name="chevron-down" />
            </button>
            <div className="home-example-popover">
            <ul className="home-example-options" id={`${id}-options`} ref={menu}
                role="listbox" tabIndex={-1} aria-labelledby={`${id}-label`} aria-hidden={!open}
                aria-activedescendant={open ? `${id}-option-${activeIndex}` : undefined}
                onKeyDown={navigateOptions}>
                {options.map(({ slug, title }, index) => (
                    <li key={slug} id={`${id}-option-${index}`} role="option"
                        aria-selected={slug === value} data-active={index === activeIndex}
                        onPointerDown={(event) => event.preventDefault()}
                        onPointerMove={() => setActiveIndex(index)} onClick={() => chooseExample(index)}>
                        <span>{title}</span>
                        {slug === value && <Icon name="check2" />}
                    </li>
                ))}
            </ul>
            {open && footer}
            </div>
        </div>
    );
}

