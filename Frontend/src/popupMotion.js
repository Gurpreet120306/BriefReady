const motions = new WeakMap();

function isOpen(popup) {
    return popup?.matches("[open], :popover-open");
}

function reducedMotion() {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function buttonFrame(popup, origin) {
    const bounds = popup.getBoundingClientRect();
    if (!bounds.width || !bounds.height || !origin?.width || !origin.height) return null;

    const x = origin.left + origin.width / 2 - (bounds.left + bounds.width / 2);
    const y = origin.top + origin.height / 2 - (bounds.top + bounds.height / 2);
    const zoom = popup.currentCSSZoom || 1;
    return {
        transform: `translate(${x / zoom}px, ${y / zoom}px) scale(${Math.min(1, origin.width / bounds.width)}, ${Math.min(1, origin.height / bounds.height)})`,
        opacity: 0.35,
    };
}

export function expandFrom(popup, trigger, fallback = trigger?.getBoundingClientRect()) {
    const motion = { trigger, fallback };
    motions.set(popup, motion);
    if (reducedMotion()) return;

    requestAnimationFrame(() => {
        if (!popup.isConnected || !isOpen(popup) || motions.get(popup) !== motion || motion.closing) return;
        const start = buttonFrame(popup, fallback);
        if (start) {
            motion.animation = popup.animate([start, { transform: "none", opacity: 1 }],
                { duration: 300, easing: "cubic-bezier(.22, 1, .36, 1)" });
        }
    });
}

export function closePopup(popup) {
    if (!isOpen(popup)) return;
    const motion = motions.get(popup);
    if (motion?.closing) return;

    function finish() {
        if (isOpen(popup)) {
            if (popup instanceof HTMLDialogElement) {
                popup.close();
                if (motion?.trigger?.isConnected && (document.activeElement === document.body || popup.contains(document.activeElement))) {
                    motion.trigger.focus({ preventScroll: true });
                }
            }
            else popup.hidePopover();
        }
        delete popup.dataset.popupClosing;
        motions.delete(popup);
    }

    if (!motion || reducedMotion()) {
        finish();
        return;
    }

    const style = getComputedStyle(popup);
    const start = { transform: style.transform, opacity: style.opacity };
    motion.animation?.cancel();
    const triggerBounds = motion.trigger?.getBoundingClientRect();
    const end = buttonFrame(popup, triggerBounds?.width ? triggerBounds : motion.fallback);
    if (!end) {
        finish();
        return;
    }

    motion.closing = true;
    popup.dataset.popupClosing = "";
    motion.animation = popup.animate([start, { ...end, opacity: 0 }],
        { duration: 230, easing: "cubic-bezier(.4, 0, .65, 1)", fill: "forwards" });
    motion.animation.onfinish = () => {
        finish();
        motion.animation.cancel();
    };
}

export function showDialogFrom(dialog, trigger, origin = trigger?.getBoundingClientRect()) {
    if (!dialog || dialog.open) return;
    dialog.showModal();
    expandFrom(dialog, trigger, origin);
}

export function dialogDismissal(blocked = false) {
    return {
        onCancel(event) {
            event.preventDefault();
            if (!blocked) closePopup(event.currentTarget);
        },
        onClick(event) {
            const dialog = event.currentTarget;
            if (blocked || event.target !== dialog) return;
            const bounds = dialog.getBoundingClientRect();
            if (event.clientX < bounds.left || event.clientX > bounds.right ||
                event.clientY < bounds.top || event.clientY > bounds.bottom) closePopup(dialog);
        },
    };
}
