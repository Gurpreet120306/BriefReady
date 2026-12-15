import { callingCodes } from "./callingCodes";

export default function CallingCodeSelect({ label = "Country calling code", value, onChange, disabled }) {
    return (
        <select aria-label={label} value={value} disabled={disabled}
            onChange={(event) => onChange(event.target.value)}>
            {callingCodes.map(([code, country, flag]) => (
                <option key={code} value={code} aria-label={`${country} ${code}`}>{flag} {code}</option>
            ))}
            <option value="">Other</option>
        </select>
    );
}
