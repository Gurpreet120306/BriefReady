import { useEffect, useId, useRef } from "react";
import { Link } from "react-router-dom";

export default function GuestSignupPrompt({
    title, children, triggerLabel = "Sign in", triggerClassName = "button button-primary",
    triggerContent = triggerLabel, autoOpen = true, returnTo,
}) {
    const dialog = useRef(null);
    const heading = useId();

    useEffect(() => {
        const popup = dialog.current;
        if (autoOpen && popup && !popup.open) popup.showModal();
        return () => { if (popup?.open) popup.close(); };
    }, [autoOpen]);

    return <>
        <button type="button" className={triggerClassName} aria-label={triggerLabel} title={triggerLabel}
            onClick={() => dialog.current?.showModal()}>{triggerContent}</button>
        <dialog ref={dialog} className="brief-share-dialog guest-signup-dialog" aria-labelledby={heading}>
            <h2 id={heading}>{title}</h2>
            <p>{children}</p>
            <div className="brief-actions">
                <button type="button" className="button button-secondary" onClick={() => dialog.current?.close()}>Maybe later</button>
                <Link className="button button-primary" to="/login" state={returnTo ? { returnTo } : undefined}
                    onClick={() => dialog.current?.close()}>Sign in</Link>
            </div>
        </dialog>
    </>;
}
