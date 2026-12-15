import { useId } from "react";

export default function AuthRoleSelect({ role, onChange, disabled }) {
    const id = useId();

    return (
        <div className="auth-field auth-role-field">
            <label htmlFor={id}>Sign up as</label>
            <select id={id} name="role" value={role} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
                <option value="client">Client</option>
                <option value="developer">Developer</option>
            </select>
        </div>
    );
}
