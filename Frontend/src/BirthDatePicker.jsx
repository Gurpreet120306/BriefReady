import "./Login.css";

const calendarMonths = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
];

function BirthDateOption({ label, name, options, value, onChange, groupName }) {
    const selected = options.find((option) => option.value === value);

    function closeOptions(details) {
        details.open = false;
        details.querySelector("summary")?.focus();
    }

    return (
        <div className="reset-birth-part">
            <span>{label}</span>
            <input type="hidden" name={name} value={value} />
            <details name={groupName} onKeyDown={(event) => {
                if (event.key === "Escape" && event.currentTarget.open) {
                    event.preventDefault();
                    closeOptions(event.currentTarget);
                }
            }}>
                <summary aria-label={`${label}: ${selected?.label || "Choose an option"}`}>
                    <span>{selected?.label || `Select ${label.toLowerCase()}`}</span>
                    <i className="bi bi-chevron-down" aria-hidden="true" />
                </summary>
                <ul className="reset-birth-options">
                    {options.map((option) => (
                        <li key={option.value}>
                            <button type="button" aria-pressed={value === option.value}
                                onClick={(event) => {
                                    onChange(option.value);
                                    closeOptions(event.currentTarget.closest("details"));
                                }}>
                                {option.label}
                            </button>
                        </li>
                    ))}
                </ul>
            </details>
        </div>
    );
}

export default function BirthDatePicker({ value, onChange, required = false, id, hint, error }) {
    const latestYear = new Date().getFullYear();
    const months = calendarMonths.map((label, index) => ({ label, value: index + 1 }));
    const days = Array.from({ length: 31 }, (_, index) => ({ label: index + 1, value: index + 1 }));
    const years = Array.from({ length: latestYear - 1899 }, (_, index) => ({
        label: latestYear - index, value: latestYear - index,
    }));

    return (
        <fieldset className="reset-birth-date" aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-hint ${id}-error` : `${id}-hint`}>
            <legend>Date of birth{required && <span className="text-link" aria-hidden="true"> *</span>}</legend>
            <div className="reset-birth-date-columns">
                <BirthDateOption label="Month" name="birth_month" options={months} groupName={id} value={value.month} onChange={(next) => onChange({ ...value, month: next })} />
                <BirthDateOption label="Day" name="birth_day" options={days} groupName={id} value={value.day} onChange={(next) => onChange({ ...value, day: next })} />
                <BirthDateOption label="Year" name="birth_year" options={years} groupName={id} value={value.year} onChange={(next) => onChange({ ...value, year: next })} />
            </div>
            <small id={`${id}-hint`} className="field-hint">{hint}</small>
            {error && <small id={`${id}-error`} className="field-hint profile-field-error" role="alert">{error}</small>}
        </fieldset>
    );
}

