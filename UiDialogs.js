(() => {
    'use strict';
    let active, cached;
    // Explicit promises replace blocking browser confirms. Never reuse one
    // action's answer for a second action triggered while it is open.
    globalThis.WMOFDialogs = Object.freeze({
        confirm(message, {title = 'Confirm', confirmText = 'OK', cancelText = 'Cancel', danger = false} = {}) {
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
            dialog.append(header, body, actions);
            document.body.append(dialog);
            document.querySelector('shared-modal-host')?.register(dialog);
            return new Promise((resolve, reject) => {
                active = dialog;
                let accepted = false, settled = false;
                const finish = () => {
                    if (settled) return;
                    settled = true;
                    active = undefined;
                    dialog.remove();
                    if (previousFocus?.isConnected && !previousFocus.closest('[inert]')) previousFocus.focus({preventScroll: true});
                    resolve(accepted);
                };
                cancel.addEventListener('click', () => dialog.close());
                accept.addEventListener('click', () => {accepted = true; dialog.close();});
                dialog.oncancel = event => {event.preventDefault(); dialog.close();};
                dialog.addEventListener('close', finish, {once: true});
                try {dialog.showModal(); cancel.focus({preventScroll: true});}
                catch (error) {active = undefined; dialog.remove(); reject(error);}
            });
        }
    });
})();
