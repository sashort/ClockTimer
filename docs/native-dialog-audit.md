# Native dialog audit

App-generated browser alert, confirm and prompt dialogs are replaced by the asynchronous `WMOFDialogs.confirm` UI in Order Filler, Drop-In, Access Tokens and the Speech Command Editor. The audit found ten native confirmation calls and no native alert or text prompt calls. The Auto Goal Menu's local `confirm()` function commits a selection; it is not a browser dialog.

Covered actions: deleting a Down photo; discarding a trip draft; deleting a trip from the editor or Trip Log; deleting an access token; removing a training variant, contributor contributions or a speech menu with child commands; and resetting training data.

Callers must await the result before modifying data. Cancel, Escape and closing the dialog resolve false. Cancel receives initial focus, and repeated requests while a confirmation is open resolve false rather than applying an answer to another action. Text is inserted as text content. App confirmations use the existing shared modal host and theme styles; admin pages use the same control with their matching navy and gray palette. Access Tokens retains its nonce-based CSP.

## Browser-owned navigation protection

The existing `beforeunload` safeguards remain for unsaved speech-editor changes and trip data held only in memory. These are browser-owned page-close/reload protections, not application alert/confirm/prompt calls. Browsers do not allow an asynchronous custom dialog to delay tab closing or reloading. Removing these guards would remove the last warning before unsaved data can be lost.
