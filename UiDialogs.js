(() => {
    'use strict';
    let active, cached;
    // Explicit promises replace blocking browser confirms. Never reuse one
    // action's answer for a second action triggered while it is open.
    globalThis.WMOFDialogs = Object.freeze({
        get active() { return Boolean(active); },
        confirm(message, {title = 'Confirm', confirmText = 'OK', cancelText = 'Cancel', danger = false, timeoutMilliseconds = 0, signal} = {}) {
            if (signal?.aborted) return Promise.resolve(false);
            if (active) return Promise.resolve(false);
            const previousFocus = document.activeElement;
            const dialog = cached || (cached = document.createElement('dialog'));
            dialog.replaceChildren();
            dialog.className = 'app-dialog ui-confirmation-dialog';
            dialog.setAttribute('aria-label', title);
            const header = document.createElement('header');
            header.className = 'dialog-header';
            const heading = document.createElement('h2');
            heading.textContent = title;
            header.append(heading);
            const body = document.createElement('p');
            body.className = 'ui-confirmation-message';
            body.id = 'ui-confirmation-message';
            body.textContent = String(message);
            const countdown = timeoutMilliseconds > 0 ? document.createElement('p') : undefined;
            if (countdown) {
                countdown.className = 'ui-confirmation-countdown';
                countdown.setAttribute('role', 'timer');
                countdown.setAttribute('aria-live', 'off');
            }
            dialog.setAttribute('aria-describedby', body.id);
            const actions = document.createElement('footer');
            actions.className = 'dialog-actions two-actions';
            const cancel = document.createElement('button');
            cancel.type = 'button';
            cancel.autofocus = true;
            cancel.textContent = cancelText;
            const accept = document.createElement('button');
            accept.type = 'button';
            accept.className = danger ? 'danger' : 'primary-action';
            accept.textContent = confirmText;
            actions.append(cancel, accept);
            dialog.append(header, body);
            if (countdown) dialog.append(countdown);
            dialog.append(actions);
            document.body.append(dialog);
            document.querySelector('shared-modal-host')?.register(dialog);
            return new Promise((resolve, reject) => {
                active = dialog;
                let accepted = false, settled = false;
                let timeout, countdownInterval;
                const abort = () => dialog.close();
                const finish = () => {
                    if (settled) return;
                    settled = true;
                    clearTimeout(timeout);
                    clearInterval(countdownInterval);
                    signal?.removeEventListener('abort', abort);
                    active = undefined;
                    dialog.remove();
                    if (previousFocus?.isConnected && !previousFocus.closest('[inert]')) previousFocus.focus({preventScroll: true});
                    resolve(accepted);
                };
                cancel.addEventListener('click', () => dialog.close());
                accept.addEventListener('click', () => {accepted = true; dialog.close();});
                dialog.oncancel = event => {event.preventDefault(); dialog.close();};
                dialog.addEventListener('close', finish, {once: true});
                try {
                    dialog.showModal(); cancel.focus({preventScroll: true});
                    signal?.addEventListener('abort', abort, {once: true});
                    if (signal?.aborted) abort();
                    if (countdown) {
                        const deadline = Date.now() + timeoutMilliseconds;
                        const update = () => {countdown.textContent = `Closes in ${Math.max(0, Math.ceil((deadline-Date.now())/1000))}s`;};
                        update();
                        countdownInterval = setInterval(update, 1000);
                        timeout = setTimeout(abort, timeoutMilliseconds);
                    }
                }
                catch (error) {active = undefined; dialog.remove(); reject(error);}
            });
        }
    });
})();
