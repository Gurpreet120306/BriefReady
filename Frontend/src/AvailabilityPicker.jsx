import { useId, useRef, useState } from "react";
import { availabilityModes, saveAvailability, useAvailability } from "./availabilityPreference";
import "./AvailabilityPicker.css";

export default function AvailabilityPicker({ accountId, compact = false }) {
    const [open, setOpen] = useState(false);
    const active = useAvailability(accountId);
    const label = availabilityModes.find(({ id }) => id === active).label;
    const trayId = useId();
    const trigger = useRef(null);

    function close() {
        setOpen(false);
        trigger.current?.focus({ preventScroll: true });
    }

    return <div className={`availability-picker${compact ? " availability-compact" : ""}`} data-open={open}
        onKeyDown={(event) => {
            if (compact && open && event.key === "Escape") {
                event.preventDefault();
                close();
            }
        }}
        onBlur={(event) => {
            if (compact && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
        }}>
        {compact && <button ref={trigger} type="button" className="availability-trigger" data-mode={active}
            aria-label={`Availability: ${label}`} title={label} aria-expanded={open} aria-controls={trayId}
            onClick={() => setOpen((previous) => !previous)} />}
        <div id={trayId} role="group" aria-label="Availability mode" className="availability-options" inert={compact && !open}>
            {availabilityModes.map(({ id, label: name, icon }) => (
                <button type="button" key={id} data-mode={id} aria-pressed={active === id} aria-label={name} title={name}
                    onClick={() => {
                        saveAvailability(accountId, id);
                        if (compact) close();
                    }}>
                    <i className={`bi bi-${icon}`} aria-hidden="true" />{!compact && <span>{name}</span>}
                </button>
            ))}
        </div>
        {!compact && <p className="visually-hidden" role="status">Availability mode: {label}</p>}
    </div>;
}
