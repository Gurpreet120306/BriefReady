import { useId, useRef } from "react";
import { expandFrom } from "./popupMotion";
import { BOARD_STAGES, nextDeveloperStage, workflowStageIcons } from "./boardState";

const scopeOptions = [
    { value: "needs_clarification", label: "Suggested", icon: "circle", tone: "suggested" },
    { value: "confirmed", label: "Confirmed", icon: "check-circle-fill", tone: "confirmed" },
];
const priorityOptions = [
    { value: "urgent", label: "Urgent", icon: "exclamation-circle", tone: "urgent" },
    { value: "high", label: "High", icon: "chevron-double-up", tone: "high" },
    { value: "medium", label: "Medium", icon: "dash", tone: "medium" },
    { value: "low", label: "Low", icon: "chevron-down", tone: "low" },
    { value: "", label: "No priority", icon: "flag" },
];

function Icon({ name }) {
    return <i className={`bi bi-${name}`} aria-hidden="true" />;
}

function DeliverableMenu({ title, itemTitle, active, sections, disabled }) {
    const id = useId();
    const trigger = useRef(null);
    const popup = useRef(null);
    const label = active?.label ?? title;

    function toggle() {
        const menu = popup.current;
        const button = trigger.current;
        if (menu.matches(":popover-open")) {
            menu.hidePopover();
            return;
        }

        const bounds = button.getBoundingClientRect();
        const margin = 8;
        const below = window.innerHeight - bounds.bottom - margin * 2;
        const above = bounds.top - margin * 2;
        const menuHeight = sections.reduce((height, { options }) => height + 32 + options.length * 44, 12);
        const openUp = below < menuHeight && above > below;
        const width = Math.min(224, window.innerWidth - margin * 2);
        const left = Math.max(margin, Math.min(bounds.left, window.innerWidth - width - margin));
        menu.style.setProperty("--menu-width", `${width}px`);
        menu.style.setProperty("--menu-left", `${left}px`);
        menu.style.setProperty("--menu-max-height", `${openUp ? above : below}px`);
        menu.style.setProperty("--menu-top", openUp ? "auto" : `${bounds.bottom + 5}px`);
        menu.style.setProperty("--menu-bottom", openUp ? `${window.innerHeight - bounds.top + 5}px` : "auto");
        menu.showPopover({ source: button });
        expandFrom(menu, button, bounds);
        (menu.querySelector('button[aria-pressed="true"]:enabled') ?? menu.querySelector("button:enabled"))?.focus({ preventScroll: true });
    }

    function onMenuKeyDown(event) {
        if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        const buttons = Array.from(event.currentTarget.querySelectorAll("button:enabled"));
        const current = buttons.indexOf(document.activeElement);
        const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1
            : (current + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length;
        buttons[next]?.focus();
    }

    return <div className={`deliverable-menu-cell${active?.tone ? ` tone-${active.tone}` : ""}`}
        onDragStart={(event) => event.preventDefault()}>
        <button ref={trigger} className="deliverable-menu-trigger" type="button"
            aria-label={`${title} for ${itemTitle}${active ? `: ${label}` : ""}`}
            aria-controls={id} popoverTarget={id} disabled={disabled}
            onClick={(event) => { event.preventDefault(); toggle(); }}>
            <Icon name={active?.icon ?? "three-dots"} /><span>{label}</span>
            <i className="bi bi-chevron-down deliverable-menu-chevron" aria-hidden="true" />
        </button>
        <div ref={popup} id={id} popover="auto" className="deliverable-option-menu"
            role="group" aria-label={`${title} options for ${itemTitle}`} onKeyDown={onMenuKeyDown}>
            {sections.map((section) => (
                <div key={section.label} className="deliverable-menu-section" role="group" aria-label={section.label}>
                    <p className="field-label" aria-hidden="true">{section.label}</p>
                    {section.options.map(({ value, label: text, icon, tone, disabled: optionDisabled }) => {
                        const selected = value === section.selected;
                        return <button key={value} type="button" className={tone ? `tone-${tone}` : undefined} disabled={optionDisabled}
                            aria-pressed={section.selected === undefined ? undefined : selected} onClick={() => {
                                popup.current.hidePopover();
                                trigger.current.focus({ preventScroll: true });
                                if (!selected) section.onSelect(value);
                            }}>
                            <Icon name={icon} /><span>{text}</span>
                            {selected && <Icon name="check2" />}
                        </button>;
                    })}
                </div>
            ))}
        </div>
    </div>;
}

function scopeOption(status) {
    return status === "confirmed" ? scopeOptions[1] : scopeOptions[0];
}

function priorityOption(priority) {
    return priorityOptions.find(({ value }) => value === priority) ?? priorityOptions.at(-1);
}

function prioritySection(priority, onSelect) {
    return { label: "Priority", options: priorityOptions, selected: priorityOption(priority).value, onSelect };
}

export function WorkflowStatusMenu({ item, stage, saving, waitsForClientReview, onSelect }) {
    const allowed = nextDeveloperStage(stage);
    const options = BOARD_STAGES.map(([value, label]) => ({
        value, label, icon: workflowStageIcons[value],
        disabled: waitsForClientReview && value !== stage && value !== allowed,
    }));
    const active = options.find(({ value }) => value === stage);
    const choices = options.map((option) => ({
        ...option,
        label: waitsForClientReview && option.value === allowed
            ? (stage === "todo" ? "Start work" : item.review_feedback ? "Resubmit for review" : "Submit for review")
            : option.label,
    }));
    return <DeliverableMenu title="Workflow status" itemTitle={item.title} active={active}
        sections={[{ label: "Move to", options: choices, selected: stage, onSelect }]}
        disabled={saving || (waitsForClientReview && !allowed)} />;
}

export function PriorityMenu({ item, disabled, onSelect }) {
    return <DeliverableMenu title="Priority" itemTitle={item.title} active={priorityOption(item.priority)}
        sections={[prioritySection(item.priority, onSelect)]} disabled={disabled} />;
}

export function ScopeBadge({ status }) {
    const option = scopeOption(status);
    return <span className={`deliverable-scope-badge tone-${option.tone}`}>
        <Icon name={option.icon} />{option.label}
    </span>;
}

export function PriorityBadge({ priority, showUnset = false }) {
    const option = priorityOption(priority);
    if (!option.value && !showUnset) return null;
    return <span className={`deliverable-priority-badge${option.tone ? ` tone-${option.tone}` : ""}`}>
        <Icon name={option.icon} />{option.label}
    </span>;
}

export function DeliverableActions({ item, disabled, onScope, onPriority, onEdit, onRemove }) {
    const sections = [];
    if (onScope) sections.push({
        label: "Scope status", options: scopeOptions, selected: scopeOption(item.status).value, onSelect: onScope,
    });
    sections.push(prioritySection(item.priority, onPriority));
    const actions = [
        ...(onEdit ? [{ value: "edit", label: "Edit", icon: "pencil" }] : []),
        ...(onRemove ? [{ value: "remove", label: "Remove", icon: "trash3", tone: "delete" }] : []),
    ];
    if (actions.length) sections.push({
        label: "Actions", options: actions, onSelect: (action) => (action === "edit" ? onEdit : onRemove)(),
    });
    return <DeliverableMenu title="Actions" itemTitle={item.title} sections={sections} disabled={disabled} />;
}
