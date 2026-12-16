// Stable literal-prefix tree; regexes remain the final matching authority.
class SpeechCommandIndex {
    #trees = new Map();
    #records = new Map();
    #nextOrder = 0;
    #observer;
    generation = 0;

    constructor(root = document.documentElement) {
        this.root = root;
        for (const element of root.querySelectorAll('[speech-pattern]')) this.#register(element);
        const Observer = globalThis.MutationObserver || root.ownerDocument?.defaultView?.MutationObserver;
        if (typeof Observer === 'function') {
            this.#observer = new Observer(records => this.#reconcile(records));
            this.#observer.observe(root, {subtree: true, childList: true, attributes: true,
                attributeFilter: ['speech-noun', 'speech-modal', 'speech-scope', 'popover', 'speech-pattern', 'speech-persist', 'speech-skippable', 'speech-chain-context', 'speech-chain-next', 'speech-command-chain-head', 'speech-chain-surface', 'speech-chain-transition', 'speech-available',
                    'speech-independent', 'speech-slot-key', 'speech-wait-for-slots', 'speech-authorized', 'speech-function', 'speech-preproc', 'speech-preproc-context',
                    'speech-preproc-field', 'speech-collect', 'data-speech-input', 'hidden', 'disabled', 'inert', 'aria-hidden', 'open', 'primed']});
        }
    }

    static literalPrefix(pattern) {
        // Only index syntax whose leading literals are certain. Alternatives,
        // lookarounds and variable-leading patterns safely use the fallback.
        if (!pattern?.startsWith('^')) return [];
        let literal = '', complete = false;
        for (let i = 1; i < pattern.length; i++) {
            const char = pattern[i];
            if (char === '$' && i === pattern.length - 1) {complete = true; break;}
            if ('\\()[]{}.*+?|^$'.includes(char)) {
                if ('?*{'.includes(char) && /\s$/.test(literal)) literal = literal.trimEnd();
                break;
            }
            literal += char;
            if (i === pattern.length - 1) complete = true;
        }
        // A top-level alternative can bypass all preceding literals.
        let nesting = 0, bracket = false, escaped = false;
        for (const char of pattern) {
            if (escaped) {escaped = false; continue;}
            if (char === '\\') {escaped = true; continue;}
            if (char === '[') bracket = true;
            if (char === ']') bracket = false;
            if (bracket) continue;
            if (char === '(') nesting++;
            if (char === ')') nesting--;
            if (char === '|' && nesting === 0) return [];
        }
        if (!complete && !/\s$/.test(literal)) literal = literal.replace(/\S+$/, '');
        return literal.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
    }

    #register(element) {
        const pattern = element.getAttribute('speech-pattern');
        if (!pattern || element.closest('[data-speech-input=disabled]') || !this.root.contains(element)) {this.#remove(element); return;}
        const modalMode = element.getAttribute('speech-modal') ?? element.closest('speech-menu')?.getAttribute('speech-modal');
        const reserved = ['SpeechMenu.close', 'SpeechMenu.cancel'].includes(element.getAttribute('speech-function'));
        const scope = reserved ? 'system' : ['system', 'top-level', 'default', ''].includes(modalMode) ? modalMode || 'default'
            : element.closest('dialog, [popover], details, [speech-scope]') || null;
        const nouns = element.getAttribute('speech-noun') || '';
        const previous = this.#records.get(element);
        if (previous?.pattern === pattern && previous.scope === scope && previous.nouns === nouns) return;
        const primedOwner = previous?.tree.primed.get(element);
        this.#remove(element);
        let tree = this.#trees.get(scope);
        if (!tree) this.#trees.set(scope, tree = {children: new Map(), commands: new Set(), descendants: new Set(), fallback: new Set(), primed: new Map()});
        tree.descendants.add(element);
        const prefixes = nouns ? nouns.split('|').map(noun => noun.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean))
            : [SpeechCommandIndex.literalPrefix(pattern)];
        const path = [];
        for (const words of prefixes) {
            let node = tree;
            for (const word of words) {
                let next = node.children.get(word);
                if (!next) node.children.set(word, next = {children: new Map(), commands: new Set(), descendants: new Set()});
                path.push({parent: node, word, node: next});
                next.descendants.add(element);
                node = next;
            }
            if (words.length) node.commands.add(element);
            else tree.fallback.add(element);
        }
        this.#records.set(element, {pattern, nouns, path, scope, tree, order: this.#nextOrder++});
        if (primedOwner !== undefined) {tree.primed.set(element, primedOwner); element.setAttribute('primed', '');}
        this.generation++;
    }

    #remove(element) {
        const record = this.#records.get(element);
        if (!record) return;
        if (record.tree.primed.delete(element)) element.removeAttribute('primed');
        record.tree.fallback.delete(element);
        record.tree.descendants.delete(element);
        for (const {node} of record.path) {node.commands.delete(element); node.descendants.delete(element);}
        for (const {parent, word, node} of record.path.toReversed()) {
            if (!node.descendants.size) parent.children.delete(word);
        }
        if (!record.tree.descendants.size) this.#trees.delete(record.scope);
        this.#records.delete(element);
        this.generation++;
    }

    #reconcile(records) {
        const affected = new Set();
        const collect = node => {
            if (node.nodeType !== 1) return;
            if (node.hasAttribute('speech-pattern') || this.#records.has(node)) affected.add(node);
            for (const child of node.querySelectorAll('[speech-pattern]')) affected.add(child);
            // Removed subtrees may have lost speech-pattern before delivery.
            for (const element of this.#records.keys()) if (node.contains(element)) affected.add(element);
        };
        for (const record of records) {
            if (record.type === 'attributes') {
                if (record.attributeName !== 'speech-pattern') this.generation++;
                collect(record.target);
            }
            else {for (const node of record.addedNodes) collect(node); for (const node of record.removedNodes) collect(node);}
        }
        for (const element of affected) this.#register(element);
    }

    flush() {if (this.#observer) this.#reconcile(this.#observer.takeRecords());}
    elements() {this.flush(); return [...this.#records.keys()];}
    // Load only active scope buckets. Definitions stay registered, so closing a
    // dialog unloads its commands without rebuilding patterns or prefix trees.
    activeElements(surface, openContainers = []) {
        this.flush();
        const selected = new Set();
        for (const [scope, tree] of this.#trees) {
            const global = typeof scope === 'string';
            const active = global || (surface ? scope && surface.contains(scope)
                : scope === null || openContainers.some(container => container.contains(scope)));
            for (const element of active ? tree.descendants : tree.primed.keys()) selected.add(element);
        }
        // Preserve existing tie-breaking order across scope buckets.
        return [...selected].sort((a, b) => this.#records.get(a).order - this.#records.get(b).order);
    }
    prime(element, owner) {
        this.flush();
        const record = this.#records.get(element);
        if (!record) return;
        record.tree.primed.set(element, owner);
        element.setAttribute('primed', '');
        this.generation++;
    }
    isPrimed(element, owner) {
        this.flush();
        return owner !== undefined && this.#records.get(element)?.tree.primed.get(element) === owner;
    }
    clearPrimed(owner) {
        this.flush();
        for (const tree of this.#trees.values()) for (const [element, id] of tree.primed) {
            if (owner !== undefined && id !== owner) continue;
            tree.primed.delete(element);
            element.removeAttribute('primed');
            this.generation++;
        }
    }

    clearSurfacePrimed(surface, owner) {
        this.flush();
        const tree = this.#trees.get(surface);
        if (!tree) return;
        for (const [element, id] of tree.primed) {
            if (owner !== undefined && owner !== id) continue;
            tree.primed.delete(element); element.removeAttribute('primed'); this.generation++;
        }
    }

    #accessible(node, eligible) {
        if (!eligible) return true;
        if (node.accessScope !== eligible || node.accessGeneration !== this.generation) {
            node.accessScope = eligible;
            node.accessGeneration = this.generation;
            node.accessible = [...node.descendants].some(element => eligible.has(element));
        }
        return node.accessible;
    }

    candidates(words, eligible) {
        this.flush();
        const found = new Set();
        const scopes = eligible ? new Set([...eligible].map(element => this.#records.get(element)?.scope)) : this.#trees.keys();
        for (const scope of scopes) {
            const tree = this.#trees.get(scope);
            if (!tree || !this.#accessible(tree, eligible)) continue;
            for (const element of tree.fallback) if (!eligible || eligible.has(element)) found.add(element);
            let node = tree;
            for (let i = 0; i < words.length; i++) {
                const word = words[i].toLocaleLowerCase();
                if (i === words.length - 1) {
                    for (const [key, child] of node.children) {
                        if (key.startsWith(word) && this.#accessible(child, eligible))
                            for (const command of child.descendants) if (!eligible || eligible.has(command)) found.add(command);
                    }
                }
                node = node.children.get(word);
                if (!node || !this.#accessible(node, eligible)) break;
                for (const command of node.commands) if (!eligible || eligible.has(command)) found.add(command);
                if (i === words.length - 1) for (const command of node.descendants)
                    if (!eligible || eligible.has(command)) found.add(command);
            }
        }
        return found;
    }
}

class SpeechMenu {
    static #commandBuffer;
    static #validatedBuffer() {
        return SpeechMenu.#commandBuffer ??= new globalThis.ValidatedCommandBuffer({
            onChange: detail => SpeechMenu.#emit("speechCommandBufferChanged",detail)
        });
    }
    static get commandBufferSnapshot() { return SpeechMenu.#commandBuffer?.snapshot || []; }
    static get commandSlots() { return SpeechMenu.#commandBuffer?.slots || []; }
    static get recognitionDiagnostics() { return {backend:SpeechMenu.#recognizerBackend,
        mode:SpeechMenu.#recognizer?.recognitionMode || "continuous",
        audioDelivery:SpeechMenu.#recognizer?.audioDelivery,preparation:SpeechMenu.#recognizer?.executionDiagnostics,
        slots:SpeechMenu.#recognizer?.slots || []}; }
    static #bufferTtl(element) {
        const raw=element?.getAttribute("speech-transcript-timeout") ?? element?.getAttribute("speech-response-timeout") ??
            document.querySelector('speech-mic-bar')?.getAttribute("speech-transcript-timeout");
        const value=String(raw??'2000').trim().toLowerCase();
        if(['persistent','manual','none'].includes(value))return Infinity;
        const milliseconds=Number(value.replace(/ms$|s$/,''))*(value.endsWith('s')&&!value.endsWith('ms')?1000:1);
        return value!==''&&Number.isFinite(milliseconds)&&milliseconds>=0?milliseconds:2000;
    }
    static #surfaceHandlers = new Map();
    static #surfaceOrder = [];
    static #surfaceListeners = new Map();
    static #commandIndex;
    static #selectionState;
    static get selectionState() {return SpeechMenu.#selectionState;}
    static #indexedMatching = true;
    static #index() { return SpeechMenu.#commandIndex ??= new SpeechCommandIndex(); }
    static #stopped = true;
    static #modelReady = false;
    static #sleeping = false;
    static #listeningSuspensions = 0;
    static #events = new EventTarget();
    static #separator = ",";
    static #language = "en-US";
    static #silenceTimeout = 5000;
    static #commitSilenceTimeout = 350;
    static #terminalCommitSilenceTimeout = 120;
    static #continuationSilenceTimeout = 900;
    static #vadMinimumSilenceMilliseconds = 220;
    static #maximumCandidateHoldTimeout = 1200;
    static #typedContinuationCache = new WeakMap();
    static #regexPhraseCache = new Map();
    static #speechContextRevision=0;
    static #finiteSpeechValues;
    static #languageRevision;
    static #speechVocabulary() {
        const controller=globalThis.SpeechLanguageController;
        if(SpeechMenu.#languageRevision!==controller.revision || !SpeechMenu.#finiteSpeechValues){
            SpeechMenu.#finiteSpeechValues=controller.vocabulary();
            SpeechMenu.#languageRevision=controller.revision;
            SpeechMenu.#typedContinuationCache=new WeakMap();
        }
        return SpeechMenu.#finiteSpeechValues;
    }
    static #adaptiveTiming =
        typeof globalThis
            .AdaptiveSpeechTiming ===
            "function"
            ? new globalThis
                .AdaptiveSpeechTiming()
            : undefined;
    static #speechThreshold = 0.025;
    static #preRollMilliseconds = 350;
    static #stream;
    static #micTrack;
    static #audioContext;
    static #sourceNode;
    static #captureNode;
    static #recognizer;
    static #recognizerBackend = "sherpa";
    static #externalCapture = false;
    static #webSpeechCommandIds = new WeakMap();
    static #webSpeechCommandSequence = 0;
    static #pocketSphinxGrammarNames = new Set(["commands"]);
    static #vad;
    static #pipeline = "raw";
    static #finishedUtterances = new Map();
    static #silentGain;
    static #utterance;
    static #utteranceSequence = 0;
    static #preRollFrames = [];
    static #preRollSamples = 0;
    static #startPromise;
    static #captureRecoveryPending = false;
    static #captureRecoveryPromise;
    static #captureFrameReady;
    static #sessionGeneration = 0;
    static #contextGeneration = 0;
    static #lastLevelEventAt = 0;
    static #debug = false;
    static #debugFunction = data => console.log(data);
    static #executionEnabled = true;
    static #systemExecutionPassthrough = false;
    static #executionContext;
    static #feedbackAdapter;

    static setFeedbackAdapter(adapter) { SpeechMenu.#feedbackAdapter = adapter; }

    static #continuationSession(utterance) {
        if (!utterance) return undefined;
        if (!utterance.continuation || utterance.continuation.phase === "cancelled") {
            const session = new globalThis.SpeechContinuationSession({id: utterance.id,
                onError: error => SpeechMenu.#emit("speechFeedbackError", {error, utteranceId: utterance.id})});
            session.collectors = utterance.valueCollectors;
            session.expectedSurfaces = utterance.expectedSurfaces;
            session.acceptedSpans = utterance.digestCommandSegments ||= [];
            utterance.continuation = session;
        }
        return utterance.continuation;
    }

    static deferFeedback(key, callback) {
        const id = SpeechMenu.#executionContext?.utteranceId;
        const owner = SpeechMenu.#utterance?.id === id ? SpeechMenu.#utterance : SpeechMenu.#finishedUtterances.get(id);
        if (!owner || owner.digestCommitted) return undefined;
        return SpeechMenu.#continuationSession(owner).deferFeedback(key, callback);
    }

    static #flushCommandFeedback(utterance, accepted) {
        utterance?.continuation?.settle(accepted);
    }

    static #commandFeedback(element, context, snapshot, result, utterance) {
        const run = () => {
            if (context.skippable && context.hasContinuation?.()) return;
            try { SpeechMenu.#feedbackAdapter?.complete?.({element, context, snapshot, result}); }
            catch (error) { SpeechMenu.#emit("speechFeedbackError", {error, utteranceId: context.utteranceId}); }
        };
        // Keep UI execution immediate. Only optional speech waits while an
        // interim transcript can still continue into another command.
        if (context.skippable && context.chain && utterance && !utterance.digestCommitted) {
            SpeechMenu.#continuationSession(utterance).deferFeedback(context, run);
        } else if (!utterance?.chainCanceled && !utterance?.digestExecutionFailed) run();
    }
    static #synthesizedSpeech = new Map();
    static #synthesizedSpeechSequence = 0;
    static #synthesizedSpeechGraceMilliseconds = 750;
    static #phrases = Object.freeze([]);
    static #phraseGroups = Object.freeze([]);
    static #phraseRefreshQueued = false;
    static #surfaceContextRefreshPending = false;
    static #recognizerHotwordKey = "";
    static #corrections = Object.freeze([]);
    static #correctionsRevision = "empty";
    static #builtInCorrections =
        Object.freeze([
            ...[
                ["red", -101],
                ["redd", -102]
            ]
                .map(
                    ([observed, id]) =>
                        Object.freeze({
                            id,
                            observed,
                            observedCompact:
                                observed,
                            canonical:
                                "ready",
                            canonicalCompact:
                                "ready",
                            matchType:
                                "prefix",
                            occurrences:
                                1
                        })
                )
        ]);

    static {
        const resumeCapture = () => { void SpeechMenu.#recoverCapture(); };
        document.addEventListener("visibilitychange", () => {
            if (document.visibilityState === "visible") resumeCapture();
        });
        window.addEventListener("pageshow", resumeCapture);
        window.addEventListener("focus", resumeCapture);

        const refreshPhrases =
            () => SpeechMenu.#schedulePhraseRefresh();

        const refreshSurfaceContext =
            () => {
                SpeechMenu
                    .#surfaceContextRefreshPending =
                    true;

                SpeechMenu
                    .#schedulePhraseRefresh();
            };

        for (
            const type of [
                "toggle",
                "close"
            ]
        ) {
            document.addEventListener(
                type,
                refreshSurfaceContext,
                true
            );
        }

        for (
            const type of [
                "cancel",
                "okStatusChanged"
            ]
        ) {
            document.addEventListener(
                type,
                refreshPhrases,
                true
            );
        }

        if (typeof MutationObserver === "function") {
            new MutationObserver(
                records => {
                    const surfaceChanged =
                        records.some(
                            record =>
                                record.type ===
                                    "attributes" &&
                                [
                                    "open",
                                    "hidden",
                                    "inert",
                                    "aria-hidden"
                                ].includes(
                                    record.attributeName
                                ) &&
                                record.target
                                    ?.matches?.(
                                        "dialog, [popover], details"
                                    )
                        );

                    if (surfaceChanged) {
                        SpeechMenu
                            .#surfaceContextRefreshPending =
                            true;
                    }

                    SpeechMenu
                        .#schedulePhraseRefresh();
                }
            )
                .observe(
                    document.documentElement,
                    {
                        subtree: true,
                        childList: true,
                        attributes: true,
                        attributeFilter: [
                            "speech-pattern",
                            "speech-noun",
                            "speech-modal",
                            "speech-index",
                            "data-speech-options-group",
                            "data-speech-options-category",
                            "open",
                            "hidden",
                            "disabled",
                            "inert",
                            "aria-hidden",
                            "speech-available",
                            "speech-open-ended",
                            "speech-chain-context",
                            "speech-chain-next",
                            "speech-command-chain-head",
                            "speech-chain-surface",
                            "speech-chain-transition",
                            "speech-scope",
                            "speech-authorized",
                            "speech-collect",
                            "speech-function",
                            "speech-preproc",
                            "speech-preproc-context",
                            "speech-preproc-field",
                            "primed"
                        ]
                    }
                );
        }

        queueMicrotask(refreshPhrases);
    }

    static get events() { return SpeechMenu.#events; }

    static createMicrophoneStream() {
        const track =
            SpeechMenu.#micTrack;

        if (
            !track ||
            track.readyState !== "live" ||
            typeof globalThis.MediaStream !==
                "function" ||
            typeof track.clone !==
                "function"
        ) {
            return undefined;
        }

        return new globalThis.MediaStream(
            [
                track.clone()
            ]
        );
    }
    static get debug() { return SpeechMenu.#debug; }
    static get debugFunction() { return SpeechMenu.#debugFunction; }
    static get executionEnabled() { return SpeechMenu.#executionEnabled; }
    static get systemExecutionPassthrough() { return SpeechMenu.#systemExecutionPassthrough; }
    static registerSurface(element, handlers) {
        if (!element?.isConnected || typeof handlers?.close !== 'function') {
            throw new TypeError('A connected surface and close handler are required.');
        }
        SpeechMenu.#surfaceListeners.get(element)?.();
        SpeechMenu.#surfaceHandlers.set(element, handlers);
        const toggled = event => {
            if (event.newState === 'open' || handlers.isOpen?.()) SpeechMenu.surfaceOpened(element);
            else SpeechMenu.surfaceClosed(element);
        };
        element.addEventListener('toggle', toggled);
        element.addEventListener('close', toggled);
        const detach = () => {
            element.removeEventListener('toggle', toggled);
            element.removeEventListener('close', toggled);
        };
        SpeechMenu.#surfaceListeners.set(element, detach);
        if (handlers.isOpen?.()) SpeechMenu.surfaceOpened(element);
        return () => {
            if (SpeechMenu.#surfaceHandlers.get(element) !== handlers) return;
            detach(); SpeechMenu.#surfaceListeners.delete(element);
            SpeechMenu.#surfaceHandlers.delete(element); SpeechMenu.surfaceClosed(element);
        };
    }

    static surfaceOpened(element) {
        if (!SpeechMenu.#surfaceHandlers.has(element)) return false;
        SpeechMenu.#surfaceOrder = SpeechMenu.#surfaceOrder.filter(surface => surface !== element);
        SpeechMenu.#surfaceOrder.push(element);
        return true;
    }

    static surfaceClosed(element) {
        SpeechMenu.#surfaceOrder = SpeechMenu.#surfaceOrder.filter(surface => surface !== element);
        return true;
    }

    static get activeSurface() {
        // Reconcile custom surfaces whose UI changed without a native toggle.
        for (const [element, handlers] of SpeechMenu.#surfaceHandlers) {
            if (element.isConnected && handlers.isOpen?.() && !SpeechMenu.#surfaceOrder.includes(element)) {
                SpeechMenu.#surfaceOrder.push(element);
            }
        }
        SpeechMenu.#surfaceOrder = SpeechMenu.#surfaceOrder.filter(element =>
            element.isConnected && SpeechMenu.#surfaceHandlers.get(element)?.isOpen?.());
        let active, priority = -Infinity;
        for (const element of SpeechMenu.#surfaceOrder) {
            const value = SpeechMenu.#surfaceHandlers.get(element).priority || 0;
            if (value >= priority) {active = element; priority = value;}
        }
        return active;
    }

    static #surfaceFrames() {
        SpeechMenu.activeSurface;
        const surfaces = SpeechMenu.#surfaceOrder.filter(element => element !== document.body)
            .toSorted((a, b) => (SpeechMenu.#surfaceHandlers.get(a)?.priority || 0) - (SpeechMenu.#surfaceHandlers.get(b)?.priority || 0));
        if (!surfaces.length) surfaces.push(...document.querySelectorAll('dialog[open]:not([data-speech-passive])'));
        const items = SpeechMenu.#index().elements();
        return surfaces.map(surface => ({surface, context: SpeechMenu.#chainContextTokens(items.find(element =>
            element.closest('dialog, [popover], [speech-scope]') === surface && element.hasAttribute('speech-chain-context')))[0]}));
    }

    static async close() { return SpeechMenu.#dismissSurface('close'); }
    static async cancel() { return SpeechMenu.#dismissSurface('cancel'); }

    static async #dismissSurface(intent) {
        const context = SpeechMenu.#executionContext;
        const projected = context?.chainSurface;
        const surface = projected || SpeechMenu.activeSurface;
        const handlers = SpeechMenu.#surfaceHandlers.get(surface);
        const owner = SpeechMenu.#utterance?.id === context?.utteranceId
            ? SpeechMenu.#utterance : SpeechMenu.#finishedUtterances.get(context?.utteranceId);
        const deferred = Boolean(context?.chain && projected && context.ownsProjectedSurface?.() === true &&
            handlers?.canDismissProjected?.(context) === true);
        if (projected && projected !== SpeechMenu.activeSurface && !deferred) return false;
        if (!handlers || !surface?.isConnected || (!deferred && handlers.isOpen?.() === false) ||
            handlers.canClose?.(intent) === false) return false;
        const handler = intent === 'cancel' ? handlers.cancel || handlers.close : handlers.close;
        const result = await handler({intent, surface, context});
        if (result === false) return false;
        SpeechMenu.#index().clearSurfacePrimed(surface, context?.utteranceId);
        owner?.expectedSurfaces?.delete(surface);
        SpeechMenu.#index().flush();
        return true;
    }

    static get executionContext() { return SpeechMenu.#executionContext; }
    static withExecutionContext(context, operation) {
        const previous = SpeechMenu.#executionContext;
        SpeechMenu.#executionContext = context;
        try {return operation();} finally {SpeechMenu.#executionContext = previous;}
    }

    static get synthesizedSpeechActive() { return SpeechMenu.#synthesizedSpeech.size > 0; }
    static get pipeline() { return SpeechMenu.#pipeline; }
    static get silenceTimeout() { return SpeechMenu.#silenceTimeout; }
    static get commitSilenceTimeout() { return SpeechMenu.#commitSilenceTimeout; }
    static get modelReady() {return SpeechMenu.#modelReady;}
    static #preloginExpired = false;
    static #loginResumePromise;
    static get started() { return !SpeechMenu.#preloginExpired && (Boolean(SpeechMenu.#stream) || SpeechMenu.#externalCapture || SpeechMenu.#captureRecoveryPending) && !SpeechMenu.#stopped; }
    static get muted() { return SpeechMenu.#sleeping; }
    static async setRecognitionAuthenticated(enabled) {
        try {
            if(enabled && SpeechMenu.#preloginExpired) return await SpeechMenu.#resumeAfterLogin();
            return await SpeechMenu.#recognizer?.setAuthenticated?.(Boolean(enabled));
        }
        catch (error) {if(enabled && SpeechMenu.#preloginExpired)return SpeechMenu.#resumeAfterLogin();SpeechMenu.#onSherpaError({detail:{fatal:true,message:error.message,error}});return false;}
    }
    static #resumeAfterLogin(){
        return SpeechMenu.#loginResumePromise ??= (async()=>{
            if(SpeechMenu.#commandBuffer?.pending) await new Promise(resolve=>{
                const settled=()=>{
                    if(SpeechMenu.#commandBuffer?.pending)return;
                    SpeechMenu.events.removeEventListener("speechCommandBufferChanged",settled);resolve();
                };
                SpeechMenu.events.addEventListener("speechCommandBufferChanged",settled);settled();
            });
            // Finish command settlement before a new capture generation is created.
            await new Promise(resolve=>setTimeout(resolve,0));
            if(!SpeechMenu.#preloginExpired || SpeechMenu.#stopped)return false;
            return SpeechMenu.start(SpeechMenu.#language,SpeechMenu.#separator);
        })().finally(()=>{SpeechMenu.#loginResumePromise=undefined;});
    }
    static get captureListening() {
        return SpeechMenu.started && !SpeechMenu.#captureRecoveryPending &&
            (!SpeechMenu.#audioContext || SpeechMenu.#audioContext.state === "running") &&
            (!SpeechMenu.#micTrack || SpeechMenu.#micTrack.readyState !== "ended" && !SpeechMenu.#micTrack.muted) &&
            (SpeechMenu.#recognizerBackend !== "web-speech" || SpeechMenu.#recognizer?.listening === true);
    }

    static get captureProcessing() {return SpeechMenu.#recognizer?.processing === true;}

    static get processingCapturedSpeech() {return SpeechMenu.#recognizer?.processingResult === true;}

    static get listeningSuspended() { return SpeechMenu.#listeningSuspensions > 0; }
    static get phrases() { return SpeechMenu.#phrases; }
    static get phraseGroups() { return SpeechMenu.#phraseGroups; }
    static get corrections() { return SpeechMenu.#corrections; }
    static get correctionsRevision() { return SpeechMenu.#correctionsRevision; }
    static get speechTimingSnapshot() {
        const timing =
            SpeechMenu
                .#adaptiveTiming
                ?.snapshot || {};

        const utterance =
            SpeechMenu
                .#utterance;
        const exact =
            SpeechMenu
                .#exactCandidate(
                    utterance
                );
        const streamHead =
            SpeechMenu
                .#recognitionStreamHead(
                    utterance
                );

        return {
            ...timing,
            recognition: {
                utteranceId:
                    utterance?.id,
                transcript:
                    streamHead
                        ?.transcript ||
                    utterance
                        ?.transcript ||
                    "",
                exact:
                    streamHead
                        ?.exact ??
                    Boolean(exact),
                canContinue:
                    streamHead
                        ?.canContinue ??
                    SpeechMenu
                        .#hasOpenContinuation(
                            utterance
                        ),
                candidateCount:
                    streamHead
                        ?.candidateCount ??
                    (
                        utterance
                            ?.candidatePool
                            ?.length ||
                        0
                    ),
                silenceMilliseconds:
                    Math.round(
                        Number(
                            utterance
                                ?.silenceMilliseconds
                        ) ||
                        0
                    ),
                streamDepth:
                    utterance
                        ?.streamStack
                        ?.length ||
                    0,
                streams:
                    (
                        utterance
                            ?.streamStack ||
                        []
                    ).map(
                        stream => ({
                            id:
                                stream.id,
                            transcript:
                                stream.transcript,
                            pauseMilliseconds:
                                stream.pauseMilliseconds,
                            source:
                                stream.source,
                            status:
                                stream.status,
                            exact:
                                Boolean(
                                    stream.exact
                                ),
                            canContinue:
                                Boolean(
                                    stream.canContinue
                                ),
                            repeatable:
                                Boolean(
                                    stream.repeatable
                                )
                        })
                    )
            }
        };
    }

    static configureSpeechTimingProfile(
        profile
    ) {
        return SpeechMenu
            .#adaptiveTiming
            ?.configureProfile(
                profile
            );
    }

    static setSpeechTimingTtsRate(
        value
    ) {
        return SpeechMenu
            .#adaptiveTiming
            ?.setTtsRate(
                value
            );
    }

    static beginSpeechTimingTrip() {
        return SpeechMenu
            .#adaptiveTiming
            ?.startTrip();
    }

    static finishSpeechTimingTrip() {
        return SpeechMenu
            .#adaptiveTiming
            ?.finishTrip();
    }

    static resetSpeechTimingTrip() {
        SpeechMenu
            .#adaptiveTiming
            ?.resetTrip();
    }

    static #valueContexts = new Map();

    static registerValueContext(kind, classify, constraints = {}) {
        if (!kind || typeof classify !== "function") throw new TypeError("A value context requires a classifier.");
        SpeechMenu.#valueContexts.set(kind, {classify, constraints});
    }

    static #classifySpeechValue(element, transcript, final = false, boundary) {
        const kind = element.getAttribute("speech-preproc-context");
        const registration = SpeechMenu.#valueContexts.get(kind);
        const classify = registration?.classify;
        const field = element.getAttribute("speech-preproc-field");
        if (!classify || !field) return undefined;
        const pattern = new RegExp(element.getAttribute("speech-pattern"), "i");
        const value = pattern.exec(transcript)?.groups?.[field];
        if (value === undefined) return undefined;
        const prefix = boundary && pattern.exec(boundary.transcript)?.groups?.[field];
        const collector = new globalThis.SpeechValueCollector({...registration.constraints,
            classify:(text, options)=>classify(text, {...options,boundary:options.boundaryValue})});
        collector.update([{id:'value',text:value,final:false}]);
        const result = collector.evaluate({boundary:final,
            ...(prefix === undefined ? {} : {boundaryValue:{value:prefix,remainder:boundary.remainder}})});
        if (!["valid", "incomplete", "malformed", "defer"].includes(result?.status))
            throw new TypeError("A value context must classify input as valid, incomplete, malformed or defer.");
        return {...result, element};
    }

    static async wake({
        utteranceId,
        transcript,
        signal
    } = {}) {
        if (signal?.aborted) {
            return false;
        }

        utteranceId ??=
            SpeechMenu
                .#executionContext
                ?.utteranceId;
        transcript ??=
            SpeechMenu
                .#executionContext
                ?.transcript;

        const changed = SpeechMenu.#sleeping;
        if (changed && utteranceId === undefined &&
            ["suspended", "interrupted"].includes(SpeechMenu.#audioContext?.state))
            await SpeechMenu.#audioContext.resume();
        SpeechMenu.#sleeping =
            false;
        SpeechMenu
            .#schedulePhraseRefresh();

        if (changed && utteranceId === undefined) {
            // A muted decoder may still hold its wake-only grammar. An idle
            // capture has no command ownership to transfer: retire it and let
            // the next voiced frame build the current UI grammar from scratch.
            // Spoken Wake stays on its existing command/continuation queue.
            const idle = SpeechMenu.#utterance;
            if (!idle?.chainActive) {
                if (idle) {
                    SpeechMenu.#finishUtterance("microphone-wake", false);
                    SpeechMenu.#finishedUtterances.delete(idle.id);
                }
                SpeechMenu.#preRollFrames = [];
                SpeechMenu.#preRollSamples = 0;
                SpeechMenu.#vad?.reset?.();
            }
        }

        SpeechMenu.#emit(
            "unmuted",
            {
                changed,
                utteranceId,
                transcript
            }
        );

        return true;
    }

    static async sleep({
        utteranceId,
        transcript,
        signal
    } = {}) {
        if (signal?.aborted) {
            return false;
        }

        utteranceId ??=
            SpeechMenu
                .#executionContext
                ?.utteranceId;
        transcript ??=
            SpeechMenu
                .#executionContext
                ?.transcript;

        SpeechMenu.#sleeping =
            true;
        SpeechMenu
            .#schedulePhraseRefresh();

        SpeechMenu.#emit(
            "muted",
            {
                utteranceId,
                transcript
            }
        );

        return true;
    }

    static isCommandImplemented(element) {
        if (!(element instanceof Element)) {
            return false;
        }

        const speechFunction =
            element.getAttribute(
                "speech-function"
            );

        if (
            !SpeechMenu
                .#resolve(
                    speechFunction
                )
        ) {
            return false;
        }

        const speechPreproc =
            element.getAttribute(
                "speech-preproc"
            );

        return (
            !speechPreproc ||
            speechPreproc.split(",").map(name => name.trim()).filter(Boolean)
                .every(name => Boolean(SpeechMenu.#resolve(name)))
        );
    }

    static set silenceTimeout(value) {
        const milliseconds = Number(value);
        if (!Number.isFinite(milliseconds) || milliseconds < 100) {
            throw new RangeError("SpeechMenu.silenceTimeout must be at least 100 milliseconds.");
        }
        SpeechMenu.#silenceTimeout = Math.round(milliseconds);
        SpeechMenu.#emit("silenceTimeoutChanged", {
            silenceTimeout: SpeechMenu.#silenceTimeout
        });
    }
    static set commitSilenceTimeout(value) {
        const milliseconds = Number(value);
        if (!Number.isFinite(milliseconds) || milliseconds < 100) {
            throw new RangeError("SpeechMenu.commitSilenceTimeout must be at least 100 milliseconds.");
        }
        SpeechMenu.#commitSilenceTimeout = Math.round(milliseconds);
        SpeechMenu.#emit("commitSilenceTimeoutChanged", {
            commitSilenceTimeout: SpeechMenu.#commitSilenceTimeout
        });
    }
    static set debug(value) {
        const next = Boolean(value);
        if (next === SpeechMenu.#debug) return;
        SpeechMenu.#debug = next;
        SpeechMenu.#emit("debugToggled", {debug: next});
    }
    static set debugFunction(value) {
        SpeechMenu.#debugFunction =
            typeof value === "function"
                ? value
                : data => console.log(data);
        SpeechMenu.#emit("debugFunctionChanged", {
            debugFunction: SpeechMenu.#debugFunction
        });
    }

    static registerSynthesizedSpeech(value) {
        const text =
            SpeechMenu
                .#normalizeTranscript(
                    value
                );

        if (!text) {
            return undefined;
        }

        const id =
            ++SpeechMenu
                .#synthesizedSpeechSequence;

        SpeechMenu.#synthesizedSpeech
            .set(
                id,
                {
                    text,
                    expiresAt:
                        Infinity,
                    timer:
                        undefined
                }
            );

        return id;
    }

    static unregisterSynthesizedSpeech(
        id,
        {
            graceMilliseconds =
                SpeechMenu
                    .#synthesizedSpeechGraceMilliseconds
        } = {}
    ) {
        const entry =
            SpeechMenu
                .#synthesizedSpeech
                .get(id);

        if (!entry) {
            return false;
        }

        clearTimeout(
            entry.timer
        );

        const delay =
            Math.max(
                0,
                Number(
                    graceMilliseconds
                ) || 0
            );

        if (delay === 0) {
            SpeechMenu
                .#synthesizedSpeech
                .delete(id);
            return true;
        }

        entry.expiresAt =
            performance.now() +
            delay;

        entry.timer =
            setTimeout(
                () => {
                    SpeechMenu
                        .#synthesizedSpeech
                        .delete(id);
                },
                delay
            );

        return true;
    }

    static set executionEnabled(value) {
        const next =
            Boolean(value);

        if (
            next ===
            SpeechMenu.#executionEnabled
        ) {
            return;
        }

        SpeechMenu.#executionEnabled =
            next;

        SpeechMenu.#emit(
            "speechExecutionChanged",
            {
                enabled:
                    next
            }
        );
    }

    static set systemExecutionPassthrough(value) {
        const next =
            Boolean(value);

        if (
            next ===
            SpeechMenu.#systemExecutionPassthrough
        ) {
            return;
        }

        SpeechMenu.#systemExecutionPassthrough =
            next;

        SpeechMenu.#emit(
            "speechSystemExecutionPassthroughChanged",
            {
                enabled:
                    next
            }
        );
    }

    static set pipeline(value) {
        const next =
            String(value || "raw")
                .toLocaleLowerCase();

        if (
            next !== "raw" &&
            next !== "silero"
        ) {
            throw new RangeError(
                'SpeechMenu.pipeline must be "raw" or "silero".'
            );
        }

        if (
            SpeechMenu.started ||
            SpeechMenu.#startPromise
        ) {
            throw new Error(
                "SpeechMenu.pipeline cannot change while speech recognition is running."
            );
        }

        SpeechMenu.#pipeline =
            next;

        SpeechMenu.#emit(
            "speechPipelineChanged",
            {
                pipeline:
                    next
            }
        );
    }

    static async loadCorrections(
        url = "api/speech-corrections/?language=en-US"
    ) {
        try {
            const response =
                await fetch(
                    url,
                    {
                        credentials:
                            "same-origin",
                        cache:
                            "no-store",
                        headers: {
                            "Accept":
                                "application/json"
                        }
                    }
                );

            const data =
                await response.json();

            if (
                !response.ok ||
                !Array.isArray(
                    data.corrections
                )
            ) {
                throw new Error(
                    data.message ||
                    "Speech corrections could not be loaded."
                );
            }

            SpeechMenu.#corrections =
                Object.freeze(
                    data.corrections
                        .filter(
                            correction =>
                                correction &&
                                correction.enabled !== false &&
                                typeof correction.observed ===
                                    "string" &&
                                typeof correction.canonical ===
                                    "string"
                        )
                        .map(
                            correction =>
                                Object.freeze({
                                    id:
                                        Number(
                                            correction.id
                                        ) || 0,
                                    observed:
                                        SpeechMenu
                                            .#normalizeTranscript(
                                                correction.observed
                                            ),
                                    observedCompact:
                                        String(
                                            correction.observedCompact ||
                                            SpeechMenu
                                                .#compactTranscript(
                                                    correction.observed
                                                )
                                        ),
                                    canonical:
                                        SpeechMenu
                                            .#normalizeTranscript(
                                                correction.canonical
                                            ),
                                    canonicalCompact:
                                        String(
                                            correction.canonicalCompact ||
                                            SpeechMenu
                                                .#compactTranscript(
                                                    correction.canonical
                                                )
                                        ),
                                    matchType:
                                        correction.matchType ===
                                            "prefix"
                                            ? "prefix"
                                            : "exact",
                                    occurrences:
                                        Number(
                                            correction.occurrences
                                        ) || 1
                                })
                        )
                );

            SpeechMenu.#correctionsRevision =
                String(
                    data.revision ||
                    "unknown"
                );

            SpeechMenu.#emit(
                "speechCorrectionsChanged",
                {
                    corrections:
                        SpeechMenu.#corrections,
                    revision:
                        SpeechMenu.#correctionsRevision
                }
            );

            return true;
        }
        catch (error) {
            globalThis
                .WMOFPresentationSetters
                ?.cancelSpeechResponse?.(
                    responseSession
                );

            SpeechMenu.#emit(
                "speechCorrectionsFailed",
                {
                    error,
                    message:
                        error?.message ||
                        "Speech corrections could not be loaded."
                }
            );

            return false;
        }
    }

    static async start(language = "en-US", listSeparator = ",") {
        if (globalThis.WMOF_SPEECH_BACKEND !== "web-speech" && !navigator.mediaDevices?.getUserMedia) {
            SpeechMenu.#emit("speechRecognitionFailed", {
                error: "NotSupportedError",
                message: "Microphone capture is not supported by this browser."
            });
            return false;
        }

        if (SpeechMenu.#startPromise) return SpeechMenu.#startPromise;
        if (SpeechMenu.#captureRecoveryPending) return SpeechMenu.#recoverCapture();
        if (SpeechMenu.started && SpeechMenu.#modelReady) return true;

        if(SpeechMenu.#preloginExpired){
            await SpeechMenu.#releaseCapture({preserveCommands:true});
            SpeechMenu.#preloginExpired=false;
        }
        SpeechMenu.#language =
            typeof language === "string" && language.trim()
                ? language
                : "en-US";

        SpeechMenu.#separator =
            typeof listSeparator === "string" && listSeparator
                ? listSeparator
                : ",";

        SpeechMenu.#sleeping = false;
        SpeechMenu.#stopped = false;
        SpeechMenu.#modelReady = false;

        const generation = ++SpeechMenu.#sessionGeneration;

        SpeechMenu.#startPromise = (async () => {
            let stream;

            try {
                if(globalThis.WMOF_SPEECH_BACKEND === "web-speech")return await SpeechMenu.#startWebSpeech(generation);
                stream = await navigator.mediaDevices.getUserMedia({
                    audio: {
                        echoCancellation: false,
                        noiseSuppression: false,
                        autoGainControl: false
                    }
                });

                if (
                    SpeechMenu.#stopped ||
                    generation !== SpeechMenu.#sessionGeneration
                ) {
                    for (const track of stream.getTracks()) {
                        try { track.stop(); } catch {}
                    }
                    return false;
                }

                const AudioContextCtor =
                    window.AudioContext ||
                    window.webkitAudioContext;

                if (!AudioContextCtor) {
                    throw new Error(
                        "Web Audio is not supported by this browser."
                    );
                }

                const context =
                    new AudioContextCtor();

                if (context.state === "suspended") {
                    await context.resume();
                }

                const AudioWorkletNodeCtor =
                    window.AudioWorkletNode ||
                    globalThis.AudioWorkletNode;

                if (
                    !context.audioWorklet ||
                    typeof AudioWorkletNodeCtor !== "function" ||
                    !(
                        typeof globalThis.SherpaRecognizer === "function" ||
                        (["vosk","vosk-server"].includes(globalThis.WMOF_SPEECH_BACKEND) &&
                            globalThis.WMOF_VOSK_CONFIG &&
                            typeof globalThis.VoskRecognizer === "function") ||
                        (
                            globalThis.WMOF_SPEECH_BACKEND === "pocketsphinx" &&
                            globalThis.WMOF_POCKETSPHINX_CONFIG &&
                            typeof globalThis.PocketSphinxRecognizer === "function" &&
                            typeof globalThis.PocketSphinxGrammarCatalog === "function"
                        )
                    ) ||
                    (
                        SpeechMenu.#pipeline === "silero" &&
                        typeof globalThis.SileroVad !== "function"
                    )
                ) {
                    try { await context.close(); } catch {}
                    throw new Error(
                        "This browser does not support the WMOF client speech runtime."
                    );
                }

                const usePocketSphinx =
                    globalThis.WMOF_SPEECH_BACKEND === "pocketsphinx" &&
                    Boolean(globalThis.WMOF_POCKETSPHINX_CONFIG) &&
                    typeof globalThis.PocketSphinxRecognizer === "function";
                const useVoskServer = globalThis.WMOF_SPEECH_BACKEND === "vosk-server";
                const useVosk = ["vosk","vosk-server"].includes(globalThis.WMOF_SPEECH_BACKEND) &&
                    Boolean(globalThis.WMOF_VOSK_CONFIG) &&
                    typeof globalThis.VoskRecognizer === "function";
                if (["vosk","vosk-server"].includes(globalThis.WMOF_SPEECH_BACKEND) &&
                    (!useVosk || (useVoskServer && typeof globalThis.VoskServerRecognizer !== "function"))) {
                    throw new Error("The requested Vosk backend is not configured.");
                }

                await context.audioWorklet.addModule(
                    globalThis.SherpaRecognizer?.assetUrl
                        ? globalThis.SherpaRecognizer.assetUrl("speech/SpeechAudioWorklet.js")
                        : new URL("speech/SpeechAudioWorklet.js", document.baseURI).href
                );

                const recognizer = useVosk
                    ? new (useVoskServer ? globalThis.VoskServerRecognizer : globalThis.WMOF_VOSK_CONFIG.recognitionMode === "parallel" ? globalThis.VoskSlotRecognizer : globalThis.WMOF_VOSK_CONFIG.contextHandoff ? globalThis.VoskContextRecognizer : globalThis.VoskRecognizer)({
                        ...(useVoskServer ? globalThis.WMOF_VOSK_SERVER_CONFIG : globalThis.WMOF_VOSK_CONFIG),
                        selectHypothesis:(id,hypotheses,options)=>SpeechMenu.#selectWebSpeechHypothesis(id,hypotheses,{...options,afterBarrier:true}),
                        language: SpeechMenu.#language,
                        contextProvider:SpeechMenu.#voskContext,
                        getContextVersion:()=>JSON.stringify([SpeechMenu.#contextGeneration,SpeechMenu.#speechContextRevision,SpeechMenu.#sleeping,
                            SpeechMenu.#utterance?.id,SpeechMenu.#utterance?.digestTranscript,SpeechMenu.#utterance?.digestContext]),
                        vocabularyProvider:()=>SpeechMenu.#index().elements().map(element=>{
                            const kind=SpeechMenu.#speechValueKind(element);
                            return {pattern:element.getAttribute("speech-pattern"),
                                contexts:SpeechMenu.#chainContextTokens(element),nextContext:element.getAttribute("speech-chain-next"),atomic:element.getAttribute("speech-atomic-input"),
                                expect:kind==="clock"||kind==="clock-parts"?"time":kind==="percent"?"number":kind,
                                capture:element.getAttribute("speech-preproc-field")};
                        }),
                        getCollectionSession: id => {
                            const owner = SpeechMenu.#utterance?.id === id ? SpeechMenu.#utterance : SpeechMenu.#finishedUtterances.get(id);
                            return owner && SpeechMenu.#continuationSession(owner);
                        }
                    })
                    : usePocketSphinx
                    ? new globalThis.PocketSphinxRecognizer(globalThis.WMOF_POCKETSPHINX_CONFIG)
                    : new globalThis.SherpaRecognizer({
                        hotwords: SpeechMenu.#hotwords()
                    });
                SpeechMenu.#recognizerBackend =
                    useVosk ? "vosk" : usePocketSphinx ? "pocketsphinx" : "sherpa";

                SpeechMenu.#recognizer =
                    recognizer;

                if(useVosk)recognizer.addEventListener("alternatives",event=>SpeechMenu.#emit("speechRecognitionAlternatives",event.detail));
                if(useVosk)recognizer.addEventListener("handoff",event=>SpeechMenu.#emit("speechRecognitionHandoff",event.detail));
                if(useVosk)for(const [source,target] of [["slots","speechRecognitionSlots"],["candidate","speechRecognitionCandidate"],["metrics","speechRecognitionMetrics"]])
                    recognizer.addEventListener(source,event=>SpeechMenu.#emit(target,event.detail));
                recognizer.addEventListener(
                    "transcript",
                    SpeechMenu.#onSherpaTranscript
                );

                recognizer.addEventListener(
                    "error",
                    SpeechMenu.#onSherpaError
                );

                recognizer.addEventListener(
                    "status",
                    SpeechMenu.#onSherpaStatus
                );

                recognizer.addEventListener(
                    "utteranceEnded",
                    SpeechMenu.#onSherpaUtteranceEnded
                );

                recognizer.addEventListener("alternatives", event => SpeechMenu.#emit("speechRecognitionAlternatives", event.detail));
                await recognizer.ready;

                if (usePocketSphinx) {
                    const configuredGrammars = {
                        ...(globalThis.WMOF_POCKETSPHINX_CONFIG.grammars || {})
                    };
                    if (!configuredGrammars.commands) {
                        const catalog = globalThis.PocketSphinxGrammarCatalog;
                        const records = [...document.querySelectorAll("[speech-pattern]")]
                            .map(element => ({ pattern: element.getAttribute("speech-pattern") }))
                            .filter(record => record.pattern);
                        const commandPrefixes =
                            catalog.compileCommandPatterns(records).prefixes;
                        const fixedCommands = [];
                        for (const {pattern} of records) {
                            try {
                                // Finite captures such as (lunch|short) can be
                                // expanded into complete commands; free-form value
                                // captures are handled by their prefix grammar.
                                fixedCommands.push(...SpeechMenu.extrapolatePattern(pattern));
                                continue;
                            } catch {
                                if (/\(\?<([A-Za-z][A-Za-z0-9_]*)>/.test(pattern)) continue;
                                // Unsupported legacy regexes are omitted rather than
                                // broadened into an incorrect grammar.
                            }
                        }
                        const phrases = [...new Set([...fixedCommands, ...commandPrefixes])];
                        if (!phrases.length) {
                            throw new Error("No command phrases could be compiled for PocketSphinx.");
                        }
                        configuredGrammars.commands = catalog.compilePhrases(phrases);
                    }
                    for (const type of globalThis.PocketSphinxGrammarCatalog.valueTypes()) {
                        configuredGrammars[type] ??=
                            globalThis.PocketSphinxGrammarCatalog.compileValue(type);
                    }
                    for (const [name, grammar] of Object.entries(configuredGrammars)) {
                        await recognizer.addGrammar(name, grammar);
                    }
                    SpeechMenu.#pocketSphinxGrammarNames =
                        new Set(Object.keys(configuredGrammars));
                }

                if (
                    SpeechMenu.#pipeline === "silero"
                ) {
                    const vad =
                        new globalThis.SileroVad({
                            threshold: 0.5,
                            minSilenceDuration:
                                SpeechMenu
                                    .#vadMinimumSilenceMilliseconds /
                                1000,
                            minSpeechDuration: 0.15,
                            maxSpeechDuration: 20
                        });

                    SpeechMenu.#vad =
                        vad;

                    vad.addEventListener(
                        "speechStart",
                        SpeechMenu.#onVadSpeechStart
                    );

                    vad.addEventListener(
                        "speechEnd",
                        SpeechMenu.#onVadSpeechEnd
                    );

                    vad.addEventListener(
                        "error",
                        SpeechMenu.#onVadError
                    );

                    vad.addEventListener(
                        "status",
                        SpeechMenu.#onVadStatus
                    );

                    await vad.ready;
                }

                SpeechMenu.#connectCaptureGraph(context, stream);

                SpeechMenu.#modelReady = true;
                SpeechMenu.#emit("started", {
                    language:
                        SpeechMenu.#language,
                    recognizer:
                        SpeechMenu.#recognizerBackend,
                    pipeline:
                        SpeechMenu.#pipeline,
                    sampleRate:
                        globalThis.SherpaRecognizer
                            .sampleRate,
                    captureSettings:
                        SpeechMenu.#micTrack
                            .getSettings?.() ||
                        {},
                    silenceTimeout:
                        SpeechMenu.#silenceTimeout,
                    commitSilenceTimeout:
                        SpeechMenu.#commitSilenceTimeout,
                    deliberate: true
                });

                return true;
            }
            catch (error) {
                SpeechMenu.#stopped = true;

                if (
                    stream &&
                    stream !== SpeechMenu.#stream
                ) {
                    for (const track of stream.getTracks()) {
                        try { track.stop(); } catch {}
                    }
                }

                await SpeechMenu.#releaseCapture();

                SpeechMenu.#emit(
                    "speechRecognitionFailed",
                    {
                        error:
                            error?.name ||
                            "MicrophoneError",
                        message:
                            error?.message ||
                            String(error)
                    }
                );

                return false;
            }
            finally {
                SpeechMenu.#startPromise =
                    undefined;
            }
        })();

        return SpeechMenu.#startPromise;
    }

    static suspendListening(reason = "audio-playback") {
        SpeechMenu.#listeningSuspensions++;

        if (SpeechMenu.#listeningSuspensions === 1) {
            SpeechMenu.#preRollFrames = [];
            SpeechMenu.#preRollSamples = 0;

            SpeechMenu.#emit("listeningSuspended", {
                reason,
                count: SpeechMenu.#listeningSuspensions
            });
        }

        return SpeechMenu.#listeningSuspensions;
    }

    static resumeListening(reason = "audio-playback") {
        if (SpeechMenu.#listeningSuspensions <= 0) {
            SpeechMenu.#listeningSuspensions = 0;
            return false;
        }

        SpeechMenu.#listeningSuspensions--;

        if (SpeechMenu.#listeningSuspensions === 0) {
            SpeechMenu.#preRollFrames = [];
            SpeechMenu.#preRollSamples = 0;

            SpeechMenu.#emit("listeningResumed", {
                reason,
                count: 0
            });
        }

        return true;
    }

    static async stop() {
        SpeechMenu.#preloginExpired=false;
        const wasActive =
            !SpeechMenu.#stopped ||
            Boolean(SpeechMenu.#stream) ||
            Boolean(SpeechMenu.#startPromise);

        if (!wasActive) return false;

        SpeechMenu.#stopped = true;
        SpeechMenu.#captureRecoveryPending = false;
        SpeechMenu.#captureFrameReady?.(new DOMException("Microphone stopped.", "AbortError"));
        SpeechMenu.#sleeping = false;
        SpeechMenu.#sessionGeneration++;
        SpeechMenu.#captureRecoveryPromise = undefined;
        SpeechMenu.#commandBuffer?.cancelAll();

        if (SpeechMenu.#utterance) {
            SpeechMenu.#finishUtterance(
                "stopped",
                false
            );
        }

        await SpeechMenu.#releaseCapture();

        SpeechMenu.#emit("stopped", {
            deliberate: true
        });

        return true;
    }

    static refresh() {
        for (
            const element of
            document.querySelectorAll(
                "[speech-pattern]"
            )
        ) {
            SpeechMenu.#prepare(
                element,
                true
            );
        }

        return SpeechMenu.extrapolatePhrases();
    }

    static extrapolatePattern(pattern) {
        return Object.freeze(
            SpeechMenu
                .#expandRegexSource(
                    pattern
                )
                .slice()
        );
    }

    static withoutPhrase(
        pattern,
        phrase
    ) {
        if (
            typeof pattern !== "string" ||
            typeof phrase !== "string" ||
            !phrase.trim()
        ) {
            return pattern;
        }

        const parts =
            SpeechMenu
                .#splitPhraseExclusions(
                    pattern
                );

        const exclusion =
            SpeechMenu
                .#phraseExclusionSource(
                    phrase
                );

        if (!exclusion) {
            return pattern;
        }

        const exclusions =
            [
                ...new Set([
                    ...parts.exclusions,
                    exclusion
                ])
            ];

        return (
            "^(?!(?:" +
            exclusions.join("|") +
            ")$)(?:" +
            parts.base +
            ")$"
        );
    }

    static async planCommandChain(
        transcript
    ) {
        SpeechMenu.extrapolatePhrases();

        const probe = {
            id: -1,
            candidatePool: [],
            lastExactCandidate:
                undefined
        };

        const candidate =
            await SpeechMenu
                .#planCommandChain(
                    probe,
                    transcript
                );

        if (!candidate) {
            return undefined;
        }

        return Object.freeze({
            decision: Object.freeze({...candidate.decision}),
            exact:
                Boolean(
                    candidate.exact
                ),
            continuation:
                Boolean(
                    candidate
                        .continuation
                ),
            terminal:
                Boolean(
                    candidate.terminal
                ),
            pending:
                candidate.pending
                    ? Object.freeze({
                        editorId:
                            candidate
                                .pending
                                .element
                                ?.dataset
                                ?.speechEditorId ||
                            undefined,
                        transcript:
                            candidate
                                .pending
                                .transcript
                    })
                    : undefined,
            steps:
                Object.freeze(
                    candidate.chain
                        .map(
                            step =>
                                Object.freeze({
                                    decision: Object.freeze({...step.decision}),
                                    editorId:
                                        step
                                            .commandElement
                                            ?.dataset
                                            ?.speechEditorId ||
                                        undefined,
                                    transcript:
                                        step
                                            .segmentTranscript ||
                                        step
                                            .transcript,
                                    canonicalTranscript:
                                        step
                                            .canonicalTranscript,
                                    arguments:
                                        Object.freeze(
                                            (
                                                step
                                                    .arguments ||
                                                []
                                            )
                                                .slice()
                                        )
                                })
                        )
                )
        });
    }

    static extrapolatePhrases() {
        const groups = [];
        const intentGroups =
            new Map();
        const phrases = [];
        const seen = new Set();

        for (
            const element of
            SpeechMenu.#availableCandidates()
        ) {
            const pattern =
                element.getAttribute(
                    "speech-pattern"
                );

            if (!pattern) continue;

            const extrapolated =
                SpeechMenu
                    .#expandRegexSource(
                        pattern
                    );

            if (!extrapolated.length) {
                continue;
            }

            const menu =
                element.closest(
                    "speech-menu"
                );

            const intent =
                element
                    .getAttribute(
                        "data-speech-intent"
                    )
                    ?.trim() ||
                undefined;

            const optionsPhrase =
                element
                    .getAttribute(
                        "data-speech-options-phrase"
                    )
                    ?.trim() ||
                undefined;

            const descriptor = {
                element,
                elements: [element],
                intent,
                menu: menu || undefined,
                modal:
                    SpeechMenu
                        .#effectiveModal(
                            element
                        ),
                pattern,
                optionsGroup:
                    element
                        .getAttribute(
                            "data-speech-options-group"
                        )
                        ?.trim() ||
                    undefined,
                optionsCategory:
                    element
                        .getAttribute(
                            "data-speech-options-category"
                        )
                        ?.trim() ||
                    undefined,
                optionPhrases:
                    optionsPhrase
                        ? [optionsPhrase]
                        : undefined,
                phrases:
                    extrapolated.slice()
            };

            if (intent) {
                const existing =
                    intentGroups.get(
                        intent
                    );

                if (existing) {
                    existing.elements.push(
                        element
                    );

                    for (
                        const phrase of
                        extrapolated
                    ) {
                        if (
                            !existing.phrases
                                .includes(
                                    phrase
                                )
                        ) {
                            existing.phrases.push(
                                phrase
                            );
                        }
                    }

                    if (optionsPhrase) {
                        existing.optionPhrases ??=
                            [];

                        if (
                            !existing
                                .optionPhrases
                                .includes(
                                    optionsPhrase
                                )
                        ) {
                            existing
                                .optionPhrases
                                .push(
                                    optionsPhrase
                                );
                        }
                    }
                }
                else {
                    intentGroups.set(
                        intent,
                        descriptor
                    );
                    groups.push(
                        descriptor
                    );
                }
            }
            else {
                groups.push(
                    descriptor
                );
            }

            for (const phrase of extrapolated) {
                if (seen.has(phrase)) continue;
                seen.add(phrase);
                phrases.push(phrase);
            }
        }

        const previousPhrases =
            SpeechMenu.#phrases;
        const previousGroups =
            SpeechMenu.#phraseGroups;

        SpeechMenu.#phraseGroups =
            Object.freeze(
                groups.map(
                    group =>
                        Object.freeze({
                            ...group,
                            elements:
                                Object.freeze(
                                    group.elements.slice()
                                ),
                            optionPhrases:
                                group.optionPhrases
                                    ? Object.freeze(
                                        group
                                            .optionPhrases
                                            .slice()
                                    )
                                    : undefined,
                            phrases:
                                Object.freeze(
                                    group.phrases.slice()
                                )
                        })
                )
            );

        SpeechMenu.#phrases =
            Object.freeze(phrases);

        const phrasesChanged =
            previousPhrases.length !==
                phrases.length ||
            previousPhrases.some(
                (phrase, index) =>
                    phrase !==
                    phrases[index]
            );

        const groupsChanged =
            previousGroups.length !==
                groups.length ||
            previousGroups.some(
                (group, index) => {
                    const next =
                        groups[index];

                    return (
                        !next ||
                        group.element !==
                            next.element ||
                        group.intent !==
                            next.intent ||
                        group.pattern !==
                            next.pattern ||
                        group.optionsGroup !==
                            next.optionsGroup ||
                        group.optionsCategory !==
                            next.optionsCategory ||
                        (
                            group.optionPhrases
                                ?.length ||
                            0
                        ) !==
                            (
                                next.optionPhrases
                                    ?.length ||
                                0
                            ) ||
                        group.optionPhrases
                            ?.some(
                                (
                                    phrase,
                                    phraseIndex
                                ) =>
                                    phrase !==
                                    next
                                        .optionPhrases?.[
                                            phraseIndex
                                        ]
                            ) ||
                        group.phrases.length !==
                            next.phrases.length ||
                        group.phrases.some(
                            (
                                phrase,
                                phraseIndex
                            ) =>
                                phrase !==
                                next.phrases[
                                    phraseIndex
                                ]
                        )
                    );
                }
            );

        const speechContextChanged =
            phrasesChanged ||
            groupsChanged;

        if (
            SpeechMenu
                .#surfaceContextRefreshPending
        ) {
            SpeechMenu
                .#surfaceContextRefreshPending =
                false;

            if (speechContextChanged) {
                SpeechMenu
                    .#invalidateRecognitionContext(
                        "surface-context-change"
                    );
            }
        }

        if (
            speechContextChanged
        ) {
            SpeechMenu.#emit(
                "phrasesChanged",
                {
                    phrases:
                        SpeechMenu.#phrases,
                    phraseGroups:
                        SpeechMenu.#phraseGroups
                }
            );

        }

        /*
         * Command scope and recognizer vocabulary are separate concerns.
         * Sleep/wake, dialogs, popovers, availability, etc. can change
         * the executable phrase set without changing the vocabulary the
         * recognizer should know. Keep a stable superset of all defined
         * speech phrases so transient scope changes do not force Sherpa
         * to destroy/rebuild its recognizer between utterances.
         */
        SpeechMenu
            .#refreshRecognizerHotwords();

        return SpeechMenu.#phrases;
    }

    static #hotwords() {
        const values = [];
        const seen =
            new Set();
        const append =
            raw => {
                const value =
                    String(
                        raw ||
                        ""
                    ).trim();

                if (
                    !value ||
                    seen.has(
                        value
                    )
                ) {
                    return;
                }

                seen.add(
                    value
                );
                values.push(
                    value
                );
            };

        for (
            const value of
                globalThis
                    .WMOFLanguages?.[
                        SpeechMenu
                            .#language
                    ]
                    ?.speech
                    ?.recognitionHotwords ||
                []
        ) {
            append(
                value
            );
        }

        for (
            const element of
            document.querySelectorAll(
                "[speech-pattern]"
            )
        ) {
            const pattern =
                element.getAttribute(
                    "speech-pattern"
                );

            if (!pattern) {
                continue;
            }

            for (
                const phrase of
                SpeechMenu
                    .#expandRegexSource(
                        pattern
                    )
            ) {
                const value =
                    String(
                        phrase ||
                        ""
                    ).trim();

                append(
                    value
                );
            }
        }

        return values;
    }

    static #refreshRecognizerHotwords() {
        // Finite-grammar adapters such as Vosk obtain vocabulary from their
        // context provider. Only hotword-based adapters expose this method.
        if (typeof SpeechMenu.#recognizer?.setHotwords !== "function") return false;
        const values =
            SpeechMenu
                .#hotwords();

        const key =
            JSON.stringify(
                values
            );

        if (
            key ===
                SpeechMenu
                    .#recognizerHotwordKey
        ) {
            return false;
        }

        SpeechMenu.#recognizerHotwordKey =
            key;

        SpeechMenu.#recognizer
            ?.setHotwords(
                values
            );

        return true;
    }

    static #invalidateRecognitionContext(
        reason = "speech-context-change"
    ) {
        SpeechMenu.#contextGeneration++;
        if (SpeechMenu.#utterance?.invalidatingChain && !SpeechMenu.#stopped) {
            SpeechMenu.#utterance.contextGeneration = SpeechMenu.#contextGeneration;
            return true;
        }
        for (const buffered of SpeechMenu.#finishedUtterances.values()) {
            if (buffered.bargeInPending) buffered.contextGeneration = SpeechMenu.#contextGeneration;
        }
        if (SpeechMenu.#utterance?.bargeInPending && !SpeechMenu.#stopped) {
            // The buffered stream will be interpreted against the state left by the old queue.
            SpeechMenu.#utterance.contextGeneration = SpeechMenu.#contextGeneration;
            return true;
        }
        const chains = [SpeechMenu.#utterance, ...SpeechMenu.#finishedUtterances.values()]
            .filter(utterance => utterance?.chainActive && !utterance.chainCanceled && !utterance.digestFailed);
        if (chains.length && !SpeechMenu.#stopped) {
            const activeSurface = (SpeechMenu.activeSurface !== document.body ? SpeechMenu.activeSurface : undefined) || [...document.querySelectorAll('dialog[open]:not([data-speech-passive])')].at(-1);
            for (const chain of chains) {
                if (activeSurface && !chain.expectedSurfaces?.has(activeSurface)) {
                    // A single surface-opening action may introduce its own
                    // dialog. A pending chain must name its projected surface.
                    if (chain.commandChainExecuting && !chain.digestContext &&
                        chain.digestSteps.length === 1 && !chain.digestPending) {
                        chain.expectedSurfaces ??= new Set();
                        chain.expectedSurfaces.add(activeSurface);
                    } else {
                        chain.chainCanceled = true;
                        void globalThis.WMOFStateTransactions?.rollback(`speech:${chain.id}`, new Error("Recognition context changed."));
                        SpeechMenu.#rejectDigest(chain, 'unexpected-modal', chain.digestPending || '');
                        continue;
                    }
                }
                chain.contextGeneration = SpeechMenu.#contextGeneration;
                const session = SpeechMenu.#continuationSession(chain);
                session.expectedSurfaces = chain.expectedSurfaces;
                session.transfer(chain.digestContext, activeSurface);
            }
            return true;
        }

        SpeechMenu.#preRollFrames =
            [];
        SpeechMenu.#preRollSamples =
            0;

        SpeechMenu
            .#cancelPendingRecognitionForBargeIn();

        if (
            SpeechMenu.#pipeline ===
                "silero"
        ) {
            SpeechMenu.#vad
                ?.reset?.();
        }

        const utterance =
            SpeechMenu.#utterance;

        if (!utterance) {
            return false;
        }

        SpeechMenu
            .#cancelCandidateWork(
                utterance
            );
        SpeechMenu
            .#cancelContinuationPause(
                utterance
            );

        /*
         * A command may change the active surface while its action is still
         * completing. Non-repeatable commands already stop recognition before
         * running the action; repeatable commands do not. Mark either case as
         * stopped so the next voiced frame must begin under the new context.
         */
        if (utterance.committing) {
            utterance.contextInvalidated =
                true;

            SpeechMenu
                .#stopLiveRecognition(
                    utterance,
                    false
                );

            return true;
        }

        SpeechMenu.#finishUtterance(
            reason,
            false
        );

        return true;
    }

    static #schedulePhraseRefresh() {
        SpeechMenu.#speechContextRevision++;
        if (SpeechMenu.#phraseRefreshQueued) {
            return;
        }

        SpeechMenu.#phraseRefreshQueued =
            true;

        queueMicrotask(
            () => {
                SpeechMenu.#phraseRefreshQueued =
                    false;
                SpeechMenu.extrapolatePhrases();
            }
        );
    }

    static #emit(type, detail) {
        SpeechMenu.#events.dispatchEvent(
            new CustomEvent(
                type,
                detail === undefined
                    ? undefined
                    : {detail}
            )
        );
    }

    static #connectCaptureGraph(context, stream) {
        const track = stream.getAudioTracks()[0];
        if (!track || track.readyState === "ended") throw Error("No live microphone audio track was available.");
        SpeechMenu.#stream = stream;
        SpeechMenu.#micTrack = track;
        SpeechMenu.#audioContext = context;
        SpeechMenu.#sourceNode = context.createMediaStreamSource(stream);
        SpeechMenu.#captureNode = new globalThis.AudioWorkletNode(context, "wmof-speech-capture", {
            numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1]
        });
        SpeechMenu.#silentGain = context.createGain();
        SpeechMenu.#silentGain.gain.value = 0;
        SpeechMenu.#captureNode.port.addEventListener("message", SpeechMenu.#onAudioWorkletMessage);
        SpeechMenu.#captureNode.port.start?.();
        SpeechMenu.#sourceNode.connect(SpeechMenu.#captureNode);
        SpeechMenu.#captureNode.connect(SpeechMenu.#silentGain);
        SpeechMenu.#silentGain.connect(context.destination);
        track.addEventListener("ended", SpeechMenu.#onTrackEnded, {once: true});
    }

    static #detachCaptureGraph() {
        SpeechMenu.#micTrack?.removeEventListener("ended", SpeechMenu.#onTrackEnded);
        SpeechMenu.#captureNode?.port.removeEventListener("message", SpeechMenu.#onAudioWorkletMessage);
        for (const node of [SpeechMenu.#captureNode, SpeechMenu.#sourceNode, SpeechMenu.#silentGain]) {
            try { node?.disconnect(); } catch {}
        }
        for (const track of SpeechMenu.#stream?.getTracks() || []) track.stop();
        const context = SpeechMenu.#audioContext;
        SpeechMenu.#captureNode = SpeechMenu.#sourceNode = SpeechMenu.#silentGain = undefined;
        SpeechMenu.#stream = SpeechMenu.#micTrack = SpeechMenu.#audioContext = undefined;
        if (context && context.state !== "closed") void context.close().catch(() => {});
    }

    static #markCaptureInterrupted() {
        if (SpeechMenu.#captureRecoveryPending) return;
        SpeechMenu.#captureRecoveryPending = true;
        if (SpeechMenu.#utterance) SpeechMenu.#finishUtterance("capture-interrupted", true);
        SpeechMenu.#emit("speechCaptureInterrupted", {deliberate: false});
    }

    static async #resumeCaptureContext(context) {
        let timer;
        try {
            await Promise.race([context.resume(), new Promise((_, reject) => {
                timer = setTimeout(() => reject(Error("Microphone capture could not resume. Tap the microphone to retry.")), 5000);
            })]);
            if (context.state !== "running") throw Error("Microphone capture could not resume. Tap the microphone to retry.");
        } finally { clearTimeout(timer); }
    }

    static #waitForCaptureFrame() {
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                SpeechMenu.#captureFrameReady = undefined;
                reject(Error("Microphone recovery did not receive audio. Tap the microphone to retry."));
            }, 5000);
            SpeechMenu.#captureFrameReady = error => {
                clearTimeout(timer); SpeechMenu.#captureFrameReady = undefined;
                if (error) reject(error); else resolve();
            };
        });
    }

    static #recoverCapture() {
        if (SpeechMenu.#captureRecoveryPromise) return SpeechMenu.#captureRecoveryPromise;
        if (SpeechMenu.#stopped || SpeechMenu.#preloginExpired || !SpeechMenu.#modelReady ||
            SpeechMenu.#externalCapture || SpeechMenu.#recognizerBackend === "web-speech" ||
            (!SpeechMenu.#micTrack && !SpeechMenu.#captureRecoveryPending) ||
            document.visibilityState === "hidden") return Promise.resolve(false);
        const track = SpeechMenu.#micTrack, context = SpeechMenu.#audioContext;
        const replace = !track || track.readyState === "ended" || track.muted || !context || context.state === "closed";
        if (!replace && context.state === "running" && !SpeechMenu.#captureRecoveryPending) return Promise.resolve(true);
        const generation = SpeechMenu.#sessionGeneration;
        SpeechMenu.#markCaptureInterrupted();
        const recovery = (async () => {
            let nextStream, nextContext;
            const current = () => !SpeechMenu.#stopped && generation === SpeechMenu.#sessionGeneration;
            try {
                if (replace) {
                    SpeechMenu.#detachCaptureGraph();
                    nextStream = await navigator.mediaDevices.getUserMedia({audio: {
                        echoCancellation: false, noiseSuppression: false, autoGainControl: false
                    }});
                    if (!current()) return false;
                    const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
                    nextContext = new AudioContextCtor();
                    await SpeechMenu.#resumeCaptureContext(nextContext);
                    await nextContext.audioWorklet.addModule(globalThis.SherpaRecognizer?.assetUrl
                        ? globalThis.SherpaRecognizer.assetUrl("speech/SpeechAudioWorklet.js")
                        : new URL("speech/SpeechAudioWorklet.js", document.baseURI).href);
                    if (!current()) return false;
                    SpeechMenu.#connectCaptureGraph(nextContext, nextStream);
                } else {
                    await SpeechMenu.#resumeCaptureContext(context);
                }
                if (!current()) return false;
                await SpeechMenu.#waitForCaptureFrame();
                if (!current()) return false;
                SpeechMenu.#captureRecoveryPending = false;
                SpeechMenu.#emit("speechCaptureRecovered", {deliberate: false, muted: SpeechMenu.#sleeping});
                return true;
            } catch (error) {
                if (nextStream && SpeechMenu.#stream === nextStream) SpeechMenu.#detachCaptureGraph();
                if (current()) SpeechMenu.#emit("speechCaptureRecoveryFailed", {message: error.message, error: error.name});
                return false;
            } finally {
                if (!current() || nextStream && nextStream !== SpeechMenu.#stream) {
                    for (const oldTrack of nextStream?.getTracks() || []) if (oldTrack.readyState !== "ended") oldTrack.stop();
                    if (nextContext && nextContext.state !== "closed") void nextContext.close().catch(() => {});
                }
            }
        })().finally(() => {
            if (SpeechMenu.#captureRecoveryPromise === recovery) SpeechMenu.#captureRecoveryPromise = undefined;
        });
        SpeechMenu.#captureRecoveryPromise = recovery;
        return recovery;
    }

    static #onTrackEnded = event => {
        if (SpeechMenu.#stopped || SpeechMenu.#preloginExpired || event?.target && event.target !== SpeechMenu.#micTrack) return;
        SpeechMenu.#markCaptureInterrupted();
        void SpeechMenu.#recoverCapture();
    };

    static #onAudioWorkletMessage = event => {
        if (event.data?.type === "audio" && event.data.samples instanceof Float32Array && event.data.samples.length &&
            !SpeechMenu.#micTrack?.muted && SpeechMenu.#micTrack?.readyState !== "ended")
            SpeechMenu.#captureFrameReady?.();
        if (
            SpeechMenu.#stopped || SpeechMenu.#preloginExpired ||
            SpeechMenu.listeningSuspended ||
            !SpeechMenu.#audioContext
        ) {
            return;
        }

        const data =
            event.data;

        if (
            data?.type !== "audio" ||
            !(data.samples instanceof Float32Array) ||
            data.samples.length === 0
        ) {
            return;
        }

        const samples =
            data.samples;

        try {
        const level =
            Number.isFinite(
                Number(data.level)
            )
                ? Number(data.level)
                : 0;

        const sampleRate =
            Number(data.sampleRate) ||
            globalThis.SherpaRecognizer
                ?.sampleRate ||
            16000;

        const frame = {
            samples,
            length:
                samples.length
        };

        const frameMilliseconds =
            frame.length /
            sampleRate *
            1000;

        const now =
            performance.now();

        if (
            now -
                SpeechMenu.#lastLevelEventAt >=
                    45
        ) {
            SpeechMenu.#lastLevelEventAt =
                now;

            SpeechMenu.#emit(
                "audioLevelChanged",
                {level}
            );
        }

        if (
            SpeechMenu.#utterance &&
            SpeechMenu.#utterance
                .candidateHardCommitAt !==
                undefined &&
            now >=
                SpeechMenu.#utterance
                    .candidateHardCommitAt &&
            !SpeechMenu.#utterance
                .committed &&
            !SpeechMenu.#utterance
                .committing
        ) {
            const currentExact =
                SpeechMenu
                    .#exactCandidate(
                        SpeechMenu.#utterance
                    );

            if (currentExact) {
                void SpeechMenu
                    .#commitUtterance(
                        SpeechMenu.#utterance
                    );
            }
        }

        if (
            SpeechMenu.#pipeline ===
                "silero"
        ) {
            SpeechMenu.#vad
                ?.accept(
                    samples
                );

            if (!SpeechMenu.#utterance) {
                SpeechMenu.#appendPreRollFrame(
                    frame,
                    sampleRate
                );
            }
            else {
                SpeechMenu.#appendUtteranceFrame(
                    frame
                );
            }

            return;
        }

        if (!SpeechMenu.#utterance) {
            if (
                level >=
                SpeechMenu.#speechThreshold
            ) {
                SpeechMenu.#beginUtterance(
                    now
                );

                SpeechMenu.#appendUtteranceFrame(
                    frame
                );
            }
            else {
                SpeechMenu.#appendPreRollFrame(
                    frame,
                    sampleRate
                );
            }

            return;
        }

        if (
            (
                SpeechMenu.#utterance.committed ||
                SpeechMenu.#utterance
                    .recognitionStopped
            ) &&
            level >= SpeechMenu.#speechThreshold
        ) {
            SpeechMenu
                .#clearCandidatePool(
                    SpeechMenu.#utterance
                );

            SpeechMenu.#finishUtterance(
                "committed",
                false
            );
            SpeechMenu.#beginUtterance(now);
            SpeechMenu.#appendUtteranceFrame(frame);
            return;
        }

        SpeechMenu.#appendUtteranceFrame(
            frame
        );

        if (
            level >=
            SpeechMenu.#speechThreshold
        ) {
            const utterance =
                SpeechMenu.#utterance;
            const resumedPause =
                Number(
                    utterance
                        .silenceMilliseconds
                ) ||
                0;
            const hadOpenContinuation =
                SpeechMenu
                    .#hasOpenContinuation(
                        utterance
                    );

            if (
                resumedPause >= 70 &&
                hadOpenContinuation
            ) {
                SpeechMenu
                    .#pushRecognitionStream(
                        utterance,
                        resumedPause,
                        "raw",
                        now
                    );
            }

            if (
                utterance
                    .continuationPauseTimer !==
                        undefined ||
                utterance
                    .continuationPauseStartedAt !==
                        undefined
            ) {
                SpeechMenu
                    .#cancelContinuationPause(
                        utterance
                    );
            }

            utterance.silenceMilliseconds =
                0;
        }
        else {
            const utterance =
                SpeechMenu.#utterance;

            utterance.silenceMilliseconds +=
                frameMilliseconds;

            if (
                !utterance.committed &&
                !utterance.committing
            ) {
                const repeatable =
                    SpeechMenu
                        .#repeatableStreamHead(
                            utterance
                        );
                const openContinuation =
                    SpeechMenu
                        .#hasOpenContinuation(
                            utterance
                        );

                if (
                    repeatable &&
                    utterance
                        .silenceMilliseconds >=
                        SpeechMenu
                            .#streamSeparationMilliseconds()
                ) {
                    SpeechMenu
                        .#finishUtterance(
                            "repeatable-silence",
                            false
                        );

                    return;
                }

                if (openContinuation) {
                    if (
                        utterance
                            .continuationPauseTimer ===
                                undefined &&
                        utterance
                            .silenceMilliseconds >=
                            SpeechMenu
                                .#continuationPauseBoundaryMilliseconds()
                    ) {
                        /*
                         * The pause boundary is intentionally fast and
                         * independent of speech rate. Crossing it starts
                         * the continuation dispatch hold; it does not
                         * end recognition. If speech resumes during the
                         * hold, the timer is cancelled above and the
                         * phrase keeps growing.
                         */
                        utterance
                            .continuationPauseStartedAt =
                            now -
                            utterance
                                .silenceMilliseconds;

                        SpeechMenu
                            .#armContinuationPauseDeadline(
                                utterance
                            );
                    }
                }
                else if (
                    utterance
                        .silenceMilliseconds >=
                        SpeechMenu
                            .#commitSilenceTimeout
                ) {
                    const exactCandidate =
                        SpeechMenu
                            .#exactCandidate(
                                utterance
                            );

                    if (exactCandidate) {
                        void SpeechMenu
                            .#commitUtterance(
                                utterance
                            );
                    }
                }
            }

            if (
                SpeechMenu.#utterance &&
                SpeechMenu.#utterance
                    .silenceMilliseconds >=
                    SpeechMenu.#silenceTimeout
            ) {
                SpeechMenu.#finishUtterance(
                    "silence",
                    true
                );
            }
        }
        } finally {
            if (SpeechMenu.#recognizer?.continuousInput)
                void SpeechMenu.#recognizer.acceptAudio(samples).catch(() => {});
        }
    };

    static #onVadSpeechStart = event => {
        if (
            SpeechMenu.#stopped ||
            SpeechMenu.#pipeline !==
                "silero"
        ) {
            return;
        }

        if (
            SpeechMenu.#utterance
                ?.recognitionStopped
        ) {
            SpeechMenu.#finishUtterance(
                "recognition-committed",
                false
            );
        }

        if (SpeechMenu.#utterance) {
            if (
                SpeechMenu
                    .#hasOpenContinuation(
                        SpeechMenu.#utterance
                    )
            ) {
                const utterance =
                    SpeechMenu
                        .#utterance;
                const pauseStartedAt =
                    utterance
                        .continuationPauseStartedAt;
                const now =
                    performance.now();

                if (
                    Number.isFinite(
                        pauseStartedAt
                    )
                ) {
                    SpeechMenu
                        .#pushRecognitionStream(
                            utterance,
                            now -
                                pauseStartedAt,
                            "silero",
                            now
                        );
                }

                SpeechMenu
                    .#cancelContinuationPause(
                        utterance
                    );

                SpeechMenu.#emit(
                    "speechVadChanged",
                    {
                        pipeline: "silero",
                        detected: true,
                        resumed: true,
                        processMilliseconds:
                            Number(
                                event.detail
                                    ?.processMilliseconds
                            ) || 0,
                        maxProcessMilliseconds:
                            Number(
                                event.detail
                                    ?.maxProcessingMilliseconds
                            ) || 0
                    }
                );
            }

            return;
        }

        const now =
            performance.now();

        SpeechMenu.#emit(
            "speechVadChanged",
            {
                pipeline: "silero",
                detected: true,
                processMilliseconds:
                    Number(
                        event.detail
                            ?.processMilliseconds
                    ) || 0,
                maxProcessMilliseconds:
                    Number(
                        event.detail
                            ?.maxProcessingMilliseconds
                    ) || 0
            }
        );

        SpeechMenu.#beginUtterance(
            now
        );
    };

    static #onVadSpeechEnd = event => {
        if (
            SpeechMenu.#pipeline !==
                "silero"
        ) {
            return;
        }

        SpeechMenu.#emit(
            "speechVadChanged",
            {
                pipeline: "silero",
                detected: false,
                processMilliseconds:
                    Number(
                        event.detail
                            ?.processMilliseconds
                    ) || 0,
                maxProcessMilliseconds:
                    Number(
                        event.detail
                            ?.maxProcessingMilliseconds
                    ) || 0
            }
        );

        if (
            SpeechMenu.#utterance
        ) {
            const utterance =
                SpeechMenu.#utterance;
            if (
                !utterance.committed &&
                !utterance.committing &&
                SpeechMenu
                    .#hasOpenContinuation(
                        utterance
                    )
            ) {
                /*
                 * Silero has already detected the pause quickly. Keep
                 * recognition alive and let only the continuation
                 * dispatch timer vary with speech rate. If speech resumes
                 * first, #onVadSpeechStart cancels this pending dispatch.
                 */
                utterance
                    .continuationPauseStartedAt =
                    performance.now() -
                    SpeechMenu
                        .#vadMinimumSilenceMilliseconds;

                SpeechMenu
                    .#armContinuationPauseDeadline(
                        utterance
                    );

                return;
            }

            if (
                !utterance.committed &&
                !utterance.committing &&
                SpeechMenu
                    .#exactCandidate(
                        utterance
                    )
            ) {
                void SpeechMenu
                    .#commitUtterance(
                        utterance
                    );
            }
            else {
                SpeechMenu.#finishUtterance(
                    "vad-silence",
                    true
                );
            }
        }
    };

    static #onVadError = event => {
        const detail =
            event.detail || {};

        SpeechMenu.#emit(
            "speechRecognitionFailed",
            {
                error:
                    detail.error ||
                    "SileroVadError",
                message:
                    detail.message ||
                    "Silero VAD failed."
            }
        );
    };

    static #onVadStatus = event => {
        const status =
            event.detail?.status ||
            "";

        if (!status) {
            return;
        }

        SpeechMenu.#emit(
            "speechRecognitionStatusChanged",
            {
                status:
                    `VAD: ${status}`
            }
        );
    };

    static #appendPreRollFrame(
        frame,
        sampleRate
    ) {
        SpeechMenu.#preRollFrames.push(
            frame
        );

        SpeechMenu.#preRollSamples +=
            frame.length;

        const maximumSamples =
            sampleRate *
            (
                SpeechMenu.#preRollMilliseconds /
                1000
            );

        while (
            SpeechMenu.#preRollSamples >
                maximumSamples &&
            SpeechMenu.#preRollFrames
                .length > 0
        ) {
            const removed =
                SpeechMenu.#preRollFrames.shift();

            SpeechMenu.#preRollSamples -=
                removed.length;
        }
    }

    static #beginUtterance(now) {
        SpeechMenu
            .#cancelPendingRecognitionForBargeIn();

        const id =
            ++SpeechMenu.#utteranceSequence;

        const preRollFrames =
            SpeechMenu.#preRollFrames
                .splice(0);

        const sampleCount =
            SpeechMenu.#preRollSamples;

        SpeechMenu.#preRollSamples =
            0;

        const wallStartedAt =
            new Date(
                performance.timeOrigin +
                now
            );

        SpeechMenu.#utterance = {
            id,
            orchestrationEvent: globalThis.WMOFCoordinator?.beginEvent("utterance", {source: "voice", utteranceId: id}),
            sessionGeneration:
                SpeechMenu.#sessionGeneration,
            contextGeneration:
                SpeechMenu.#contextGeneration,
            startedAt: now,
            wallStartedAt:
                wallStartedAt.toISOString(),
            recognitionGrammar: (() => {
                const context = globalThis.SpeechGrammarContext?.fromUIContext({
                    mode: document.activeElement?.dataset?.speechInputMode ||
                        document.activeElement?.getAttribute?.("data-speech-input-mode") || "",
                    pinEntry: Boolean(document.activeElement?.matches?.(
                        "[autocomplete='one-time-code'], [inputmode='numeric'][maxlength='4']"
                    )),
                    dateEntry: document.activeElement?.type === "date",
                    timeEntry: document.activeElement?.type === "time"
                });
                const requested = context?.grammar || "commands";
                return SpeechMenu.#pocketSphinxGrammarNames.has(requested)
                    ? requested
                    : "commands";
            })(),
            silenceMilliseconds: 0,
            sampleCount,
            transcript: "",
            transcriptRevision: 0,
            discardedTranscriptPrefixWords: 0,
            expectedSurfaces: new Set([...document.querySelectorAll('dialog[open]:not([data-speech-passive])')].slice(-1)),
            valueCollectors: new Map(),
            digestTranscript: "",
            digestContext: undefined,
            digestQueue: Promise.resolve(),
            digestSteps: [],
            dispatchedCommandIds: new Set(),
            chainActive: false,
            chainCanceled: false,
            digestFailed: false,
            firstTranscriptAt:
                undefined,
            candidatePool: [],
            candidatePoolController:
                undefined,
            candidateCommitTimer:
                undefined,
            candidateHardCommitTimer:
                undefined,
            candidateHardCommitAt:
                undefined,
            continuationPauseStartedAt:
                undefined,
            continuationPauseTimer:
                undefined,
            streamSequence: 1,
            streamStack: [
                {
                    id: 1,
                    baseTranscript: "",
                    transcript: "",
                    pauseMilliseconds: 0,
                    source: "initial",
                    startedAt: now,
                    wallStartedAt:
                        wallStartedAt
                            .toISOString(),
                    status: "active",
                    exact: false,
                    canContinue: false,
                    repeatable: false,
                    committedTranscript: "",
                    candidateCount: 0
                }
            ],
            lastExactCandidate:
                undefined,
            committed: false,
            committing: false,
            recognitionStopped: false
        };

        SpeechMenu.#emit(
            "utteranceStarted",
            {
                id,
                startedAt: now,
                wallStartedAt:
                    wallStartedAt.toISOString()
            }
        );

        SpeechMenu.#recognizer
            ?.beginUtterance(id);

        for (
            const frame of
            SpeechMenu.#recognizer?.continuousInput ? [] : preRollFrames
        ) {
            SpeechMenu.#recognizer
                ?.accept(
                    id,
                    frame.samples
                );
        }
    }

    static #cancelPendingRecognitionForBargeIn() {
        for (
            const [
                id,
                utterance
            ] of SpeechMenu
                .#finishedUtterances
        ) {
            // Capture has ended, but its requested final decode still owns the
            // accepted command transaction. A new utterance must not discard
            // that result and leave later state changes waiting forever.
            if (utterance.recognitionFinalPending || utterance.bargeInPending || SpeechMenu.#commandBuffer?.hasPendingOwner(utterance.id)) continue;
            if (utterance.chainActive && !utterance.chainCanceled &&
                !utterance.digestFailed && !utterance.digestCommitted) continue;
            SpeechMenu
                .#clearCandidatePool(
                    utterance
                );

            SpeechMenu
                .#stopLiveRecognition(
                    utterance,
                    false
                );

            SpeechMenu
                .#finishedUtterances
                .delete(id);
        }
    }

    static #appendUtteranceFrame(
        frame
    ) {
        const utterance =
            SpeechMenu.#utterance;

        if (!utterance) {
            return;
        }

        utterance.sampleCount +=
            frame.length;

        if (SpeechMenu.#recognizer?.continuousInput) return;

        if (SpeechMenu.#recognizerBackend === "pocketsphinx") {
            SpeechMenu.#recognizer?.accept(
                utterance.id,
                frame.samples,
                SpeechMenu.#audioContext?.sampleRate || 16000,
                utterance.recognitionGrammar || "commands"
            );
        } else {
            SpeechMenu.#recognizer?.accept(
                utterance.id,
                frame.samples
            );
        }
    }

    static #finishUtterance(
        reason,
        recognize
    ) {
        const utterance =
            SpeechMenu.#utterance;

        if (!utterance) return;
        utterance.digestClosed = true;
        if (recognize && utterance.chainActive && !utterance.digestCommitted && !utterance.chainCanceled) {
            utterance.releaseFinalResult ??= utterance.operation?.expect("recognition-final");
        }
        utterance.valueCollectors?.clear();
        SpeechMenu.#clearPrimed(utterance);
        if (["stopped", "muted", "speech-context-change", "surface-context-change"].includes(reason)) {
            utterance.chainCanceled = true;
            void (utterance.operation ? utterance.operation.cancel(new Error(reason)) :
                globalThis.WMOFStateTransactions?.rollback(`speech:${utterance.id}`, new Error(reason)));
        }

        SpeechMenu
            .#cancelContinuationPause(
                utterance
            );

        if (
            recognize &&
            !utterance.committed
        ) {
            SpeechMenu.#finishedUtterances
                .set(
                    utterance.id,
                    utterance
                );
        }

        SpeechMenu.#stopLiveRecognition(
            utterance,
            recognize
        );

        SpeechMenu.#utterance =
            undefined;

        const sampleRate =
            globalThis.SherpaRecognizer
                ?.sampleRate ||
            16000;

        const durationMilliseconds =
            utterance.sampleCount /
            sampleRate *
            1000;

        SpeechMenu.#emit(
            "utteranceFinished",
            {
                id: utterance.id,
                reason,
                startedAt:
                    utterance.startedAt,
                finishedAt:
                    performance.now(),
                durationMilliseconds,
                committed:
                    Boolean(
                        utterance.committed ||
                        utterance
                            .hadCommittedCommand
                    ),
                transcript:
                    utterance.transcript || ""
            }
        );
        globalThis.WMOFCoordinator?.endEvent(utterance.orchestrationEvent, "capture-ended");

        const exactCandidate =
            SpeechMenu
                .#exactCandidate(
                    utterance
                );

        if (
            recognize &&
            exactCandidate &&
            !utterance.committed &&
            !utterance.committing &&
            !(
                (
                    SpeechMenu.#pipeline ===
                        "silero" &&
                    reason ===
                        "vad-silence"
                ) ||
                reason ===
                    "candidate-silence"
            )
        ) {
            void SpeechMenu.#commitUtterance(
                utterance
            );
        }
        else {
            SpeechMenu
                .#clearCandidatePool(
                    utterance
                );
        }
    }

    /*
     * Scope hypotheses using the active registered command phrases before
     * they enter the live dispatcher. This is prefix-only: parameter values
     * and command-chain tails remain the planner's responsibility. Opaque
     * patterns must not disable pruning for known command starts.
     */
    static #scopeTranscriptToCommands(transcript, utterance) {
        const words = SpeechMenu.#normalizeTranscript(transcript).split(" ").filter(Boolean);
        if (!words.length) return "";

        const starts = new Set();
        const candidates = SpeechMenu.#digestCandidates(
            utterance?.digestContext, utterance?.digestSurfaceStack
        );
        for (const element of candidates) {
            const pattern = element.getAttribute("speech-pattern");
            if (!pattern) continue;
            const phrases = SpeechMenu.#expandRegexSource(pattern);
            if (!phrases.length) continue;
            for (const phrase of phrases) {
                const leadingCapture = /^<([A-Za-z][A-Za-z0-9_]*)>/.exec(String(phrase));
                if (leadingCapture && globalThis.VoskGrammarRouter && globalThis.SpeechGrammarContext) {
                    const grammar = SpeechGrammarContext.VALUE_CAPTURE_TYPES[leadingCapture[1]];
                    SpeechMenu.#speechVocabulary();
                    // Value-first commands have numeric/date/etc. starts too.
                    // Preserve those starts without exempting arbitrary junk.
                    for (const value of SpeechMenu.#finiteSpeechValues[grammar] || [])
                        starts.add(value.split(" ")[0]);
                }
                const normalized = SpeechMenu.#normalizeTranscript(
                    String(phrase).replace(/<[^>]+>/g, " ")
                );
                const first = normalized.split(" ").filter(Boolean)[0];
                // An expansion beginning with a parameter placeholder means
                // the command accepts a bare value; don't prune that input.
                if (!first) continue;
                if (/[()[\]{}*+?|\\^$]/.test(first)) continue;
                starts.add(first);
            }
        }

        // An opaque pattern must not disable pruning for every other command.
        // Retain only tokens that can begin a known command phrase; cumulative
        // Sherpa hypotheses are re-evaluated on every update, so rejected
        // leading tokens disappear as soon as they cannot match a valid start.
        if (!starts.size) return "";

        const canStart = word => [...starts].some(start =>
            start === word || start.startsWith(word)
        );
        const index = words.findIndex(canStart);
        if (index >= 0) return words.slice(index).join(" ");

        // Preserve a final partial command word while removing clearly
        // out-of-scope leading speech. Later cumulative hypotheses can finish it.
        const last = words[words.length - 1];
        return [...starts].some(start => start.startsWith(last)) ? last : "";
    }

    static #onSherpaTranscript = event => {
        const detail =
            event.detail || {};
        SpeechMenu.#emit('speechRecognizerTranscript', {
            utteranceId:detail.utteranceId, transcript:detail.transcript,
            isFinal:Boolean(detail.isFinal), backend:SpeechMenu.#recognizerBackend,
            recognitionContext:detail.recognitionContext, decoderEpoch:detail.decoderEpoch
        });
        const id =
            detail.utteranceId;
        const active =
            SpeechMenu.#utterance;
        const utterance =
            active?.id === id
                ? active
                : SpeechMenu
                    .#finishedUtterances
                    .get(id);

        if (!utterance) {
            return;
        }
        if(detail.isFinal){utterance.recognitionFinalPending=false;utterance.releaseFinalResult?.();}

        const rawTranscript = SpeechMenu.#stripSynthesizedSpeech(
            SpeechMenu.#normalizeTranscript(
                [utterance.bargeInSeed, detail.transcript].filter(Boolean).join(" ")
            )
        );
        const transcript = ["pocketsphinx", "vosk", "web-speech"].includes(SpeechMenu.#recognizerBackend)
            ? rawTranscript
            : SpeechMenu.#scopeTranscriptToCommands(rawTranscript, utterance);

        SpeechMenu.#emit("speechTranscriptScoped", {
            utteranceId: id, rawTranscript, transcript, isFinal: Boolean(detail.isFinal),
            backend: SpeechMenu.#recognizerBackend,
            recognitionContext:detail.recognitionContext, decoderEpoch:detail.decoderEpoch
        });

        if (!transcript) {
            if (detail.isFinal && (rawTranscript || !SpeechMenu.synthesizedSpeechActive)) {
                utterance.ignoredRecognition = Boolean(rawTranscript);
                utterance.digestIsFinal = true;
                SpeechMenu.#finishedUtterances.delete(id);
                SpeechMenu.#rejectDigest(utterance, "invalid-final-segment", rawTranscript);
            }
            return;
        }

        const receivedAt =
            performance.now();
        const isFirstTranscript =
            utterance.firstTranscriptAt ===
                undefined;

        if (isFirstTranscript) {
            utterance.firstTranscriptAt =
                receivedAt;
        }

        SpeechMenu.#emit(
            "speechRecognitionTiming",
            {
                backend:
                    SpeechMenu.#recognizerBackend,
                utteranceId:
                    id,
                isFinal:
                    Boolean(
                        detail.isFinal
                    ),
                isFirstTranscript,
                firstTranscriptMilliseconds:
                    utterance.firstTranscriptAt -
                    utterance.startedAt,
                transcriptMilliseconds:
                    receivedAt -
                    utterance.startedAt,
                decodeMilliseconds:
                    Number(
                        detail.decodeMilliseconds
                    ) || 0
            }
        );

        if (
            active === utterance
        ) {
            void SpeechMenu
                .#handleLiveTranscript(
                    utterance,
                    transcript,
                    Boolean(
                        detail.isFinal
                    )
                );
            return;
        }

        if (!detail.isFinal) {
            return;
        }

        SpeechMenu.#finishedUtterances
            .delete(id);

        void SpeechMenu
            .#handleCompletedTranscript(
                utterance,
                transcript
            );
    };

    static #flushNamedStream(utterance, barge, isFinal) {
        utterance.bargeInFlushing = true;
        SpeechMenu.#clearCandidatePool(utterance);
        // Capture restarts immediately; command completion remains on its existing queue.
        const previousBarrier = utterance.bargeInBarrier;
        SpeechMenu.#finishUtterance("named-barge-in", false);
        SpeechMenu.#finishedUtterances.delete(utterance.id);
        SpeechMenu.#preRollFrames.length = 0;
        SpeechMenu.#preRollSamples = 0;
        SpeechMenu.#beginUtterance(performance.now());
        const next = SpeechMenu.#utterance;
        next.bargeInSeed = barge.after;
        next.bargeInPending = true;
        next.bargeInBarrier = (async () => {
            await previousBarrier;
            await utterance.digestQueue;
            const remainder = SpeechMenu.#digestRemainder(utterance, barge.before);
            if (!utterance.digestFailed && !utterance.digestCommitted && remainder) {
                // Retain only validated command segments. Unmatched tail never rejects prior work.
                utterance.digestIsFinal = true;
                let candidate;
                let validPrefix = remainder;
                // Greedy value parsers may include trailing noise. Search longest valid prefix.
                let attempts = 0;
                while (validPrefix) {
                    if (++attempts % 8 === 0) await new Promise(resolve => setTimeout(resolve, 0));
                    const pool = await SpeechMenu.#refreshCandidatePool(utterance, validPrefix);
                    candidate = pool[0];
                    if (candidate?.chain?.length || candidate?.exact) break;
                    validPrefix = validPrefix.split(" ").slice(0, -1).join(" ");
                }
                if (candidate?.kind === "chain" && candidate.chain?.length) {
                    const valid = candidate.chain.map(step => step.segmentTranscript).join(" ");
                    SpeechMenu.#digestCandidate(utterance, {...candidate,invalid:false,remainder:""}, valid, true);
                } else if (candidate?.exact && !utterance.chainActive) {
                    await SpeechMenu.#processElement(candidate.commandElement, validPrefix, utterance.id,
                        candidate.speechMenuElement, SpeechMenu.#shouldExecuteElement(candidate.commandElement));
                }
            }
            utterance.digestCommitted = true;
            if (utterance.chainActive) await SpeechMenu.#completeDigest(utterance);
            else await utterance.digestQueue;
            if (next.sessionGeneration === SpeechMenu.#sessionGeneration) {
                next.contextGeneration = SpeechMenu.#contextGeneration;
                next.expectedSurfaces = new Set([...document.querySelectorAll('dialog[open]:not([data-speech-passive])')].slice(-1));
            }
        })().catch(error => {SpeechMenu.#emit("speechMenuCommandError", {utteranceId:utterance.id,error});})
            .finally(() => {next.bargeInPending = false;});
        globalThis.WMOFAudio?.stopAll?.();
        SpeechMenu.#emit("speechBargeIn", {utteranceId:utterance.id,nextUtteranceId:next.id,name:barge.name,
            preservedTranscript:utterance.digestTranscript, discardedTranscript:barge.before, transcript:barge.after});
        if (barge.after) SpeechMenu.#onSherpaTranscript({detail:{utteranceId:next.id, transcript:"", isFinal}});
    }

    static #onSherpaError = event => {
        const detail =
            event.detail || {};
        const affected = [SpeechMenu.#utterance, ...SpeechMenu.#finishedUtterances.values()]
            .filter(utterance => utterance && (detail.fatal || utterance.id === detail.utteranceId));
        for (const utterance of affected) {
            if (utterance.operation && !utterance.operation.settled) {
                void utterance.operation.cancel(new Error(detail.message || "Speech recognition failed."));
            }
        }

        SpeechMenu.#emit(
            detail.fatal
                ? "speechRecognitionFailed"
                : "speechRecognitionStreamingFailed",
            {
                utteranceId:
                    detail.utteranceId,
                error:
                    detail.error ||
                    "SherpaError",
                message:
                    detail.message ||
                    "Sherpa recognition failed."
            }
        );
    };

    static #onSherpaStatus = event => {
        if(event.detail?.status === "login-timeout"){
            SpeechMenu.#preloginExpired=true;
            SpeechMenu.#modelReady=false;
            SpeechMenu.#captureNode?.disconnect();
            SpeechMenu.#sourceNode?.disconnect();
            for(const track of SpeechMenu.#stream?.getTracks() || [])track.stop();
            SpeechMenu.#emit("speechCaptureEnded",{reason:"login-timeout",deliberate:false});
        }
        SpeechMenu.#emit(
            "speechRecognitionStatusChanged",
            {
                ...event.detail,
                status: event.detail?.status || ""
            }
        );
    };

    static #onSherpaUtteranceEnded = event => {
        const id =
            event.detail?.utteranceId;

        if (
            SpeechMenu.#utterance?.id === id
        ) {
            return;
        }

        const utterance =
            SpeechMenu.#finishedUtterances
                .get(id);

        if (!utterance) {
            return;
        }

        SpeechMenu.#finishedUtterances
            .delete(id);
        if (utterance.operation && !utterance.operation.settled && !utterance.digestCommitted) {
            const transcript = SpeechMenu.#stripSynthesizedSpeech(SpeechMenu.#normalizeTranscript(event.detail?.transcript || ""));
            if (transcript) void SpeechMenu.#handleCompletedTranscript(utterance, transcript);
            else void utterance.operation.cancel(new Error("Recognition ended without a final result."));
            return;
        }

        if (
            !utterance.transcript &&
            !String(
                event.detail?.transcript ||
                ""
            ).trim()
        ) {
            SpeechMenu.#emit(
                "utteranceUnrecognized",
                {
                    id
                }
            );
        }
    };

    static #stopLiveRecognition(
        utterance,
        finalize = true
    ) {
        if (
            !utterance ||
            utterance.recognitionStopped
        ) {
            return;
        }

        utterance.recognitionStopped =
            true;
        utterance.recognitionFinalPending=finalize;

        if (finalize) {
            SpeechMenu.#recognizer
                ?.finishUtterance(
                    utterance.id
                );
        }
        else {
            SpeechMenu.#recognizer
                ?.abortUtterance(
                    utterance.id
                );
        }
    }

    static #recoverOpenContinuationTranscript(
        utterance,
        transcript
    ) {
        const incoming =
            SpeechMenu
                .#normalizeTranscript(
                    transcript
                );
        // Cumulative adapters already splice decoder stages. A revised head
        // replaces its hypothesis; it is not another segment to append.
        if (SpeechMenu.#recognizer?.transcriptMode === "cumulative") return incoming;
        const stream =
            SpeechMenu
                .#recognitionStreamHead(
                    utterance
                );
        const base =
            SpeechMenu
                .#normalizeTranscript(
                    stream
                        ?.baseTranscript
                );

        if (
            !incoming ||
            !base ||
            !stream ||
            stream.source ===
                "initial" ||
            !SpeechMenu
                .#hasOpenContinuation(
                    utterance
                ) ||
            SpeechMenu
                .#streamRemainder(
                    base,
                    incoming
                ) !==
                undefined
        ) {
            return incoming;
        }

        const baseFirst =
            base.split(/\s+/)[0] ||
            "";
        const incomingFirst =
            incoming.split(/\s+/)[0] ||
            "";
        const looksLikeRevision =
            baseFirst ===
                incomingFirst ||
            baseFirst.startsWith(
                incomingFirst
            ) ||
            incomingFirst.startsWith(
                baseFirst
            );

        if (looksLikeRevision) {
            return incoming;
        }

        const recovered =
            (
                base +
                " " +
                incoming
            )
                .replace(
                    /\s+/g,
                    " "
                )
                .trim();

        SpeechMenu.#emit(
            "speechContinuationRecovered",
            {
                utteranceId:
                    utterance.id,
                streamId:
                    stream.id,
                baseTranscript:
                    base,
                observedTranscript:
                    incoming,
                recoveredTranscript:
                    recovered
            }
        );

        return recovered;
    }

    static async #handleLiveTranscript(
        utterance,
        transcript,
        isFinal,
        replan = false
    ) {
        if(isFinal)utterance?.releaseFinalResult?.();
        // Touch-only editors own input until explicitly switched to Voice.
        if (utterance?.inputSuppressed || globalThis.document?.querySelector?.('dialog[open][data-speech-input="disabled"]')) {
            if (utterance) utterance.inputSuppressed = true;
            if (isFinal && SpeechMenu.#utterance === utterance) SpeechMenu.#finishUtterance("touch-only-editor", false);
            return;
        }
        if (utterance?.bargeInBarrier) await utterance.bargeInBarrier;
        if (utterance?.segmentBarrier) {
            if (await SpeechMenu.#queueIndependentTail(utterance,transcript,isFinal)) return;
            await utterance.segmentBarrier;
        }
        if (
            !utterance ||
            utterance.committed ||
            utterance.committing ||
            SpeechMenu.#stopped ||
            SpeechMenu.#utterance !==
                utterance ||
            utterance.sessionGeneration !==
                SpeechMenu.#sessionGeneration ||
            utterance.contextGeneration !==
                SpeechMenu.#contextGeneration
        ) {
            return;
        }

        transcript =
            SpeechMenu
                .#recoverOpenContinuationTranscript(
                    utterance,
                    transcript
                );

        if (
            transcript ===
            utterance.transcript &&
            !isFinal && !replan
        ) {
            return;
        }

        utterance.transcript =
            transcript;

        SpeechMenu.#continuationSession(utterance).observe(transcript);

        // Sleep is an execution boundary. A revisable partial wake word must
        // not change the UI or expand recognition into the active commands.
        if (SpeechMenu.#sleeping && !isFinal) return;

        const revision =
            ++utterance.transcriptRevision;

        SpeechMenu.#emit(
            "utteranceTranscriptChanged",
            {
                id: utterance.id,
                transcript,
                isFinal:
                    Boolean(isFinal)
            }
        );

        if (isFinal) {
            SpeechMenu.#emit(
                "utteranceTranscribed",
                {
                    id: utterance.id,
                    transcript,
                    live: true
                }
            );
        }

        SpeechMenu
            .#cancelCandidateWork(
                utterance
            );

        const controller =
            new AbortController();

        utterance.candidatePoolController =
            controller;

        /*
         * Once a command has consumed words, remove the previously identified
         * noise prefix from each cumulative recognition result before checking
         * the consumed command prefix. Before that point, let the normal
         * candidate refresh identify and prune the prefix so collector state is
         * not reset by a second planning pass.
         */
        const normalizedTranscript =
            SpeechMenu.#normalizeTranscript(transcript);
        if (utterance.digestTranscript) {
            const words = normalizedTranscript.split(" ").filter(Boolean);
            const consumedWords = SpeechMenu.#normalizeTranscript(
                utterance.digestTranscript
            ).split(" ").filter(Boolean);
            // Recognition can revise the words that preceded the command after
            // the command has already started digesting. Re-anchor on the exact
            // consumed command prefix instead of blindly slicing the old noise
            // word count, which could now remove valid command words.
            let consumedOffset = -1;
            for (let start = 0; start <= words.length - consumedWords.length; start++) {
                if (consumedWords.every((word, index) => words[start + index] === word)) {
                    consumedOffset = start;
                    break;
                }
            }
            transcript = consumedOffset < 0
                ? normalizedTranscript
                : words.slice(consumedOffset).join(" ");
            if (transcript !== normalizedTranscript) {
                utterance.discardedTranscriptPrefixWords = consumedOffset;
                utterance.transcript = transcript;
                SpeechMenu.#emit("utteranceTranscriptChanged", {
                    id: utterance.id, transcript, isFinal: Boolean(isFinal)
                });
            }
        }
        else {
            utterance.discardedTranscriptPrefixWords = 0;
            transcript = normalizedTranscript;
        }

        utterance.digestIsFinal = Boolean(isFinal);
        let remainingTranscript = SpeechMenu.#digestRemainder(utterance, transcript);
        if (remainingTranscript === undefined) {
            SpeechMenu.#rejectDigest(utterance, "consumed-prefix-revised", transcript);
            return;
        }
        if (utterance.discardUntilCommandHead && remainingTranscript) {
            const words = remainingTranscript.split(" ").filter(Boolean);
            const candidates = SpeechMenu.#digestCandidates(utterance.digestContext, utterance.digestSurfaceStack);
            const start = words.findIndex((word, offset) => candidates.some(element =>
                SpeechMenu.#hasExplicitCommandAnchor(element, words.slice(offset).join(" "))));
            if (start < 0) {
                const partialHead = !isFinal && words.some((word, offset) => candidates.some(element =>
                    SpeechMenu.#hasExplicitCommandPrefix(element, words.slice(offset).join(" "))));
                if (partialHead) {utterance.digestPending = remainingTranscript; return;}
                SpeechMenu.#discardMalformedContinuation(utterance, remainingTranscript);
                if (isFinal && SpeechMenu.#utterance === utterance) SpeechMenu.#finishUtterance("malformed-context", false);
                return;
            }
            if (start) SpeechMenu.#discardMalformedContinuation(utterance, words.slice(0, start).join(" "));
            utterance.discardUntilCommandHead = false;
            remainingTranscript = words.slice(start).join(" ");
        }
        if (!remainingTranscript && (utterance.completedStreams || utterance.discardedStreams)) {
            if (isFinal) {
                utterance.committed = Boolean(utterance.completedStreams);
                SpeechMenu.#finishUtterance(utterance.completedStreams ? "terminal-streams-complete" : "malformed-context", false);
            }
            return;
        }
        const pool =
            await SpeechMenu
                .#refreshCandidatePool(
                    utterance,
                    remainingTranscript,
                    controller.signal
                );

        if (
            controller.signal.aborted ||
            SpeechMenu.#utterance !==
                utterance ||
            utterance.committed ||
            revision !==
                utterance.transcriptRevision ||
            utterance.candidatePoolController !==
                controller
        ) {
            return;
        }

        /*
         * The chain planner already matched from the first viable word and
         * records everything before it as ignoredPrefix. Commit that boundary
         * to the live transcript now, before digesting, and reuse the planned
         * chain rather than planning again (which would clear collector state).
         */
        transcript = SpeechMenu.#discardPlannedPrefix(utterance, pool[0], transcript, isFinal);
        remainingTranscript = SpeechMenu.#digestRemainder(utterance, transcript);

        utterance.candidatePool =
            pool;
        if (!isFinal && !pool.length && !utterance.digestSteps.length && remainingTranscript) {
            SpeechMenu.#discardMalformedContinuation(utterance, remainingTranscript);
            return;
        }
        if (SpeechMenu.#digestCandidate(utterance, pool[0], remainingTranscript, isFinal)) return;
        if (isFinal && SpeechMenu.#executionEnabled && !pool.some(candidate => candidate.exact)) {
            SpeechMenu.#rejectDigest(utterance, "invalid-final-segment", remainingTranscript);
            return;
        }

        const streamResult =
            await SpeechMenu
                .#classifyRecognitionStreamHead(
                    utterance,
                    transcript,
                    controller.signal
                );

        if (
            controller.signal.aborted ||
            SpeechMenu.#utterance !==
                utterance ||
            utterance.committed ||
            revision !==
                utterance.transcriptRevision ||
            utterance.candidatePoolController !==
                controller
        ) {
            return;
        }

        if (
            streamResult
                ?.terminal
        ) {
            const committed =
                await SpeechMenu
                    .#commitRecognitionStream(
                        utterance,
                        streamResult
                            .stream,
                        streamResult
                            .exact
                    );

            if (committed) {
                return;
            }
        }

        if (
            pool.length &&
            utterance.lastExactCandidate &&
            !SpeechMenu.#isOpenEndedParameter(utterance.lastExactCandidate.commandElement) &&
            !utterance.committed &&
            !utterance.committing
        ) {
            SpeechMenu
                .#armCandidateHardDeadline(
                    utterance
                );
        }

        if (
            !pool.length &&
            !streamResult
                ?.viable &&
            !utterance.committing &&
            !utterance.lastExactCandidate &&
            SpeechMenu
                .synthesizedSpeechActive
        ) {
            const recovered =
                await SpeechMenu
                    .#recoverBargeInTail(
                        utterance,
                        transcript,
                        controller.signal
                    );

            if (
                controller.signal.aborted ||
                SpeechMenu.#utterance !==
                    utterance ||
                utterance.committed ||
                revision !==
                    utterance.transcriptRevision
            ) {
                return;
            }

            if (recovered) {
                SpeechMenu.#emit(
                    "speechBargeInRecovered",
                    {
                        utteranceId:
                            utterance.id,
                        observed:
                            transcript,
                        recovered:
                            recovered
                                .transcript
                    }
                );

                const stream =
                    SpeechMenu
                        .#recognitionStreamHead(
                            utterance
                        );

                if (
                    stream &&
                    stream.source !==
                        "initial" &&
                    stream.status !==
                        "command"
                ) {
                    stream.transcript =
                        recovered.transcript;

                    if (
                        await SpeechMenu
                            .#commitRecognitionStream(
                                utterance,
                                stream,
                                recovered
                                    .candidate
                            )
                    ) {
                        return;
                    }
                }
                else {
                    utterance.transcript =
                        recovered.transcript;
                    utterance.candidatePool =
                        recovered.pool;

                    if (
                        await SpeechMenu
                            .#commitUtterance(
                                utterance
                            )
                    ) {
                        return;
                    }
                }
            }
        }

        SpeechMenu
            .#scheduleCandidateCommit(
                utterance,
                revision
            );
    }

    static #isPrimed(element) {
        return SpeechMenu.#index().isPrimed(element, SpeechMenu.#utterance?.id);
    }

    static #primeContext(utterance, context) {
        if (!context || utterance.digestClosed) return;
        for (const element of SpeechMenu.#chainContextCandidates(context)) {
            const surface = element.closest('dialog, [popover]');
            if (surface) {utterance.expectedSurfaces ??= new Set(); utterance.expectedSurfaces.add(surface);}
            SpeechMenu.#index().prime(element, utterance.id);
        }
    }

    static #clearPrimed(utterance) {
        SpeechMenu.#index().clearPrimed(utterance?.id);
    }

    static #digestRemainder(utterance, transcript) {
        const full = SpeechMenu.#normalizeTranscript(transcript);
        const consumed = utterance.digestTranscript || "";
        if (!consumed) return full;
        if (full === consumed) return "";
        if (full.startsWith(consumed + " ")) return full.slice(consumed.length + 1);
        // Discarded noise can be revised by ASR. Only accepted command spans
        // are immutable; never require rejected words to remain verbatim.
        let offset = 0;
        for (const segment of utterance.digestCommandSegments || []) {
            const words = full.split(" ");
            const command = segment.split(" ");
            let found = -1;
            for (let start = offset; start <= words.length - command.length; start++) {
                if (command.every((word, index) => words[start + index] === word)) {found = start; break;}
            }
            if (found < 0) return undefined;
            offset = found + command.length;
        }
        const tail = full.split(" ").slice(offset).join(" ");
        const discarded = utterance.digestDiscardedTail;
        return discarded && (tail === discarded || tail.startsWith(discarded + " "))
            ? tail.slice(discarded.length).trimStart() : tail;
    }

    static #discardPlannedPrefix(utterance, candidate, transcript, isFinal) {
        const prefix = candidate?.kind === "chain" && !utterance.digestTranscript && candidate.ignoredPrefix;
        if (!prefix) return transcript;
        const words = prefix.split(" ").filter(Boolean).length;
        utterance.discardedTranscriptPrefixWords = words;
        const head = SpeechMenu.#normalizeTranscript(transcript).split(" ").filter(Boolean).slice(words).join(" ");
        utterance.transcript = head;
        candidate.ignoredPrefix = "";
        SpeechMenu.#emit("speechUtteranceHeadLocated", {utteranceId: utterance.id,
            discardedPrefix: prefix, transcript: head, commandElement: candidate.commandElement});
        SpeechMenu.#emit("utteranceTranscriptChanged", {id: utterance.id, transcript: head, isFinal: Boolean(isFinal)});
        return head;
    }

    static #reportRecognitionRejection(utterance, outcome, reason, transcript) {
        if (!utterance || !SpeechMenu.#executionEnabled || utterance.ignoredRecognition) return;
        // Scope-pruned noise and junk after a settled independent command are
        // not new command attempts. No acoustic/backend error is handled here.
        if (!utterance.recognitionAttempt && (utterance.digestDiscardedTail ||
            utterance.completedStreams || utterance.discardedStreams || !String(transcript || "").trim())) return;
        const rootId = `${utterance.id}:${utterance.completedStreams || 0}:${utterance.discardedStreams || 0}`;
        utterance.reportedRecognitionRoots ??= new Set();
        if (utterance.reportedRecognitionRoots.has(rootId)) return;
        utterance.reportedRecognitionRoots.add(rootId);
        SpeechMenu.#emit("speechAttemptRejected", {id: utterance.id, rootId,
            source: "recognition", confirmed: true, outcome, reason, transcript});
    }

    static #rejectDigest(utterance, reason, remainder) {
        if (utterance.digestFailed || utterance.invalidatingChain) return;
        if (["no-candidates", "invalid-final-segment"].includes(reason) && utterance.digestIsFinal) {
            SpeechMenu.#reportRecognitionRejection(utterance,
                utterance.recognitionFailureOutcome || "unrecognized", reason, remainder);
        }
        utterance.digestFailed = true;
        utterance.releaseFinalResult?.();
        void (utterance.operation ? utterance.operation.cancel(new Error(reason)) :
            globalThis.WMOFStateTransactions?.rollback(`speech:${utterance.id}`, new Error(reason)));
        SpeechMenu.#flushCommandFeedback(utterance, false);
        utterance.digestFailed = true;
        utterance.valueCollectors?.clear();
        if (reason === "consumed-prefix-revised") utterance.chainCanceled = true;
        SpeechMenu.#clearPrimed(utterance);
        if (SpeechMenu.#utterance === utterance) SpeechMenu.#finishUtterance(reason, false);
        SpeechMenu.#emit("utteranceUnrecognized", {id: utterance.id, transcript: remainder, reason, fast: true});
    }

    static async #queueIndependentTail(utterance, transcript, isFinal) {
        if (!utterance || utterance.chainCanceled || SpeechMenu.#stopped) return false;
        const normalized=SpeechMenu.#normalizeTranscript(transcript);
        const remainder=SpeechMenu.#digestRemainder(utterance,normalized);
        if (!remainder) return false;
        const candidates=SpeechMenu.#index().elements().filter(element=>
            (element.hasAttribute("speech-independent")||element.hasAttribute('speech-wait-for-slots')) &&
            (SpeechMenu.#canAttemptStateCommand(element)||SpeechMenu.#candidateStateAvailable(element,true)));
        if (!candidates.length) return false;
        const plan=await SpeechMenu.#planDigest(candidates,remainder.split(" ").filter(Boolean),
            {...utterance,valueCollectors:new Map()},undefined,0,undefined,
            utterance.digestContext,utterance.digestSurfaceStack);
        if (!plan?.exact || plan.invalid || plan.pending || !plan.steps?.length ||
            (!isFinal && plan.steps.at(-1).canContinue)) return false;
        if(plan.steps.some(step=>!(step.commandElement.hasAttribute('speech-independent')||step.commandElement.hasAttribute('speech-wait-for-slots'))||step.ignoredBefore))return false;
        // Another interim/final callback may already have accepted these words.
        if (SpeechMenu.#digestRemainder(utterance,normalized)!==remainder) return true;
        utterance.transcript=normalized;
        for (const step of plan.steps) SpeechMenu.#queueDigestStep(utterance,step);
        return true;
    }

    static #reserveCommandDispatch(utterance, step) {
        const element = step.commandElement;
        const declaration = element.getAttribute("speech-execution-context");
        let executionContext = null;
        if (declaration) {
            const resolved = SpeechMenu.#resolve(declaration);
            executionContext = resolved ? resolved.fn.call(resolved.owner, Object.freeze({
                commandElement: element, transcript: step.segmentTranscript,
                arguments: Object.freeze((step.arguments || []).slice())
            })) : declaration;
            if (executionContext !== null && typeof executionContext !== "string") {
                if (typeof executionContext !== "object" || Array.isArray(executionContext) ||
                    !Object.values(executionContext).every(value => value === null || typeof value === "string"))
                    throw new TypeError("A command execution context must be null, a label, or named labels.");
                executionContext = Object.freeze(Object.fromEntries(Object.entries(executionContext).sort(([a], [b]) => a.localeCompare(b))));
            }
        }
        step.executionContext = executionContext;
        if (SpeechMenu.#recognizerBackend !== "web-speech") return true;
        let commandId = element.getAttribute("data-speech-editor-id") || element.id || SpeechMenu.#webSpeechCommandIds.get(element);
        if (!commandId) {
            commandId = "runtime-command:" + ++SpeechMenu.#webSpeechCommandSequence;
            SpeechMenu.#webSpeechCommandIds.set(element, commandId);
        }
        step.commandId=commandId;
        const identity = executionContext === null ? commandId : JSON.stringify([commandId, executionContext]);
        const dispatched = utterance.dispatchedCommandIds ??= new Set();
        if (dispatched.has(identity)) {
            SpeechMenu.#emit("speechCommandSkipped", {utteranceId: utterance.id, commandId, executionContext,
                transcript: step.segmentTranscript, reason: "already-dispatched"});
            return false;
        }
        // Reserve before invoking the action, including while its promise is pending.
        dispatched.add(identity);
        return true;
    }

    static #queueDigestStep(utterance, step) {
        SpeechMenu.#continuationSession(utterance);
        const independent = step.commandElement.hasAttribute("speech-independent")||step.commandElement.hasAttribute('speech-wait-for-slots');
        const segment = step.segmentTranscript;
        utterance.digestTranscript = [utterance.digestTranscript, step.ignoredBefore, segment].filter(Boolean).join(" ");
        (utterance.digestCommandSegments ??= []).push(segment);
        utterance.digestDiscardedTail = "";
        const scopedExecution = step.commandElement.hasAttribute("speech-execution-context");
        // Unscoped commands reserve immediately. A dynamic context is resolved
        // at dispatch, after preceding actions have settled their state changes.
        if (!scopedExecution && !SpeechMenu.#reserveCommandDispatch(utterance, step)) return;
        if (step.ignoredBefore) SpeechMenu.#emit("speechSegmentSkipped", {
            utteranceId: utterance.id, transcript: step.ignoredBefore, reason: "malformed-segment"
        });
        utterance.digestSteps.push(step);
        utterance.digestContext = step.nextContext;
        utterance.digestSurfaceStack = step.nextSurfaceStack;
        for (const frame of step.nextSurfaceStack || []) {
            utterance.expectedSurfaces ??= new Set(); utterance.expectedSurfaces.add(frame.surface);
        }
        utterance.continuation.expectedSurfaces = utterance.expectedSurfaces;
        utterance.continuation.transfer(step.nextContext, step.nextSurfaceStack?.at(-1)?.surface);
        utterance.valueCollectors?.delete(step.commandElement);
        SpeechMenu.#clearPrimed(utterance);
        SpeechMenu.#primeContext(utterance, step.nextContext);
        const nextSurface = step.nextSurfaceStack?.at(-1)?.surface;
        if (nextSurface && !utterance.digestClosed) {
            for (const element of SpeechMenu.#index().elements()) {
                if (element.closest('dialog, [popover], [speech-scope]') === nextSurface &&
                    SpeechMenu.#candidateStateAvailable(element, true)) SpeechMenu.#index().prime(element, utterance.id);
            }
        }
        SpeechMenu.#emit("speechCommandDigested", {utteranceId: utterance.id,
            commandElement: step.commandElement, transcript: segment,
            consumedTranscript: utterance.digestTranscript});
        // Observe the selected value only; speculative planner probes do not
        // represent values accepted into the command buffer.
        let acceptedValue;
        try {
            const value=SpeechMenu.#classifySpeechValue(step.commandElement,segment,Boolean(utterance.digestIsFinal));
            if(value?.status==='valid')acceptedValue=value;
            if(value) SpeechMenu.#emit('speechValueValidated', {
                utteranceId:utterance.id,commandElement:step.commandElement,transcript:segment,
                kind:step.commandElement.getAttribute('speech-preproc-context'),
                field:step.commandElement.getAttribute('speech-preproc-field'),
                status:value.status,value:value.value,components:value.components,inferred:value.inferred
            });
        } catch (error) {
            // Optional telemetry must never interrupt validated command work.
            SpeechMenu.#emit('speechValueDiagnosticError',{utteranceId:utterance.id,error});
        }
        const commandElement=step.commandElement;
        const buffer=SpeechMenu.#validatedBuffer();
        if(utterance.digestSteps.length===1){
            utterance.bufferChain={id:`${utterance.sessionGeneration}:${utterance.id}:chain:${utterance.bufferChainSequence=(utterance.bufferChainSequence||0)+1}`,status:'active'};
        }
        const bufferId=`${utterance.sessionGeneration}:${utterance.id}:component:${utterance.bufferSequence=(utterance.bufferSequence||0)+1}`;
        const slotDeclaration=commandElement.getAttribute('speech-slot-key');
        const slotProvider=slotDeclaration&&SpeechMenu.#resolve(slotDeclaration);
        const slotKey=slotProvider?slotProvider.fn.call(slotProvider.owner,{commandElement,transcript:segment}):slotDeclaration;
        if(slotKey!==null&&slotKey!==undefined&&typeof slotKey!=='string')throw TypeError('A command slot key must be a label.');
        const waitForSlotKeys=(commandElement.getAttribute('speech-wait-for-slots')||'').split(/\s+/).filter(Boolean);
        const valueRanges=[];
        if(acceptedValue){
            buffer.declareCommandSlot({id:bufferId,ownerId:utterance.id});
            const valueId=bufferId+':value';
            buffer.declareValueSlot({id:valueId,ownerId:utterance.id,ownerHeadSlotId:bufferId,context:commandElement.getAttribute('speech-preproc-context')});
            buffer.settleValueSlot(valueId,'resolved');
            valueRanges.push({startSlotId:valueId,endSlotId:valueId});
        }
        const predecessor = !independent && utterance.bufferPredecessor;
        const previousStep = !independent && utterance.digestSteps.slice(0,-1).reverse()
            .find(item=>!item.commandElement.hasAttribute("speech-independent"));
        const dependency = previousStep?.bufferCompletion || predecessor?.bufferCompletion;
        const priorQueue = utterance.digestQueue;
        const work = buffer.enqueue({
            id:bufferId,
            ownerId:utterance.id,owner:utterance,chainId:independent?bufferId:utterance.bufferChain.id,transcript:segment,commandElement,
            dependsOn:dependency?[dependency]:[],dependsOnRanges:valueRanges,waitForSlotKeys,slotKey,
            commandId:step.commandId||commandElement.getAttribute("data-speech-editor-id")||commandElement.id||commandElement.getAttribute("speech-function"),
            ttl:SpeechMenu.#bufferTtl(commandElement)
        },async () => {
            if (predecessor && (utterance.bufferPredecessorChain?.status==='failed' || predecessor.chainCanceled || predecessor.digestFailed || predecessor.digestExecutionFailed)) {
                utterance.chainCanceled=true;return false;
            }
            if ((!independent && (utterance.digestFailed || utterance.chainCanceled || utterance.digestExecutionFailed)) || SpeechMenu.#stopped ||
                utterance.sessionGeneration !== SpeechMenu.#sessionGeneration) {
                utterance.chainCanceled = true;
                SpeechMenu.#clearPrimed(utterance);
                return false;
            }
            // UI visibility may lag; hard gates are always rechecked at execution.
            if (!((independent || step.optimistic) ? SpeechMenu.#canAttemptStateCommand(step.commandElement)||SpeechMenu.#candidateStateAvailable(step.commandElement,true) : SpeechMenu.#candidateStateAvailable(step.commandElement, true))) {
                if (!independent) {
                    utterance.digestExecutionFailed = true;
                    SpeechMenu.#rejectDigest(utterance, "chain-action-unavailable", segment);
                }
                return false;
            }
            if (scopedExecution && !SpeechMenu.#reserveCommandDispatch(utterance, step)) return globalThis.ValidatedCommandBuffer.SKIPPED;
            buffer.annotate(bufferId,{commandId:step.commandId,executionContext:step.executionContext??null});
            if (!independent) {
                utterance.commandChainExecuting = true;
                utterance.digestExecutingContext = SpeechMenu.#chainContextTokens(step.commandElement)[0];
            }
            try {
                const result = await SpeechMenu.#processElement(step.commandElement, segment,
                    utterance.id, step.speechMenuElement, SpeechMenu.#shouldExecuteElement(step.commandElement),
                    undefined, utterance.wallStartedAt, true, false,
                    {independent, chain: !independent, operation: independent?undefined:utterance.operation, commandContext: step.executionContext ?? null,
                        chainSurface: step.surface, chainContext: step.context || utterance.digestExecutingContext,
                        hasContinuation: () => utterance.digestSteps.indexOf(step) < utterance.digestSteps.length - 1,
                        nextCommand: () => utterance.digestSteps[utterance.digestSteps.indexOf(step) + 1]?.commandElement.getAttribute("speech-function"),
                        isFinal: () => utterance.digestCommitted,
                        ownsProjectedSurface: () => !utterance.chainCanceled && utterance.expectedSurfaces?.has(step.surface),
                        canCommit: () => (independent || (!utterance.chainCanceled && !utterance.digestExecutionFailed)) &&
                            !SpeechMenu.#stopped && utterance.sessionGeneration === SpeechMenu.#sessionGeneration &&
                            SpeechMenu.#commandStillAuthorized(step.commandElement)});
                if (!independent && utterance.chainCanceled) return false;
                if (!result && independent) return false;
                if (!result) {
                    utterance.digestExecutionFailed = true;
                    utterance.digestSurfaceStack = step.surfaceStack;
                    utterance.digestContext = step.context;
                    SpeechMenu.#rejectDigest(utterance, "chain-action-failed", segment);
                    return false;
                }
                utterance.hadCommittedCommand = true;
                return true;
            } finally {
                if (!independent) {
                    utterance.commandChainExecuting = false;
                    utterance.digestExecutingContext = undefined;
                }
            }
        }).catch(error => {
            if (independent) {
                SpeechMenu.#emit("speechMenuCommandError", {utteranceId:utterance.id,error});return false;
            }
            utterance.digestExecutionFailed = true;
            SpeechMenu.#rejectDigest(utterance, "chain-action-error", segment);
            SpeechMenu.#emit("speechMenuCommandError", {utteranceId: utterance.id, error});
            return false;
        });
        step.bufferCompletion = {id:bufferId,completion:work};
        if (!independent) utterance.bufferCompletion = step.bufferCompletion;
        utterance.digestQueue = Promise.all([priorQueue,work]);
    }

    static #completeDigest(utterance) {
        return utterance.digestCompletion ??= (async () => {
            let drained;
            do {drained=utterance.digestQueue;await drained;} while(drained!==utterance.digestQueue);
            const transactions = globalThis.WMOFStateTransactions;
            const group = utterance.operation?.group || `speech:${utterance.id}`;
            if (utterance.digestExecutionFailed || utterance.chainCanceled) {
                await transactions?.rollback(group, new Error("The speech command was cancelled."));
                SpeechMenu.#flushCommandFeedback(utterance, false);
                return false;
            }
            utterance.releaseFinalResult?.();
            if (transactions && !(await (utterance.operation ? utterance.operation.complete() : transactions.complete(group)))) {
                utterance.chainCanceled = true;
                SpeechMenu.#rejectDigest(utterance, "state-change-reverted", utterance.transcript);
                return false;
            }
            SpeechMenu.#resolvePendingStreamsAsContinuation(utterance);
            SpeechMenu.#flushCommandFeedback(utterance, true);
            return true;
        })();
    }

    static #commitTerminalStream(utterance) {
        const transcript = utterance.digestSteps.map(step => step.segmentTranscript).join(" ");
        // Keep the acoustic utterance and its PCM overlap alive. Only the
        // completed command-processing stream ends here; later commands get
        // a new operation after the authoritative state has settled.
        utterance.segmentBarrier = SpeechMenu.#completeDigest(utterance).then(accepted => {
            if (!accepted || utterance.digestFailed || utterance.chainCanceled) return false;
            const index = utterance.completedStreams = (utterance.completedStreams || 0) + 1;
            utterance.operation = undefined;
            utterance.digestCompletion = undefined;
            utterance.releaseFinalResult = undefined;
            utterance.chainActive = false;
            utterance.recognitionAttempt = false;
            utterance.recognitionFailureOutcome = undefined;
            utterance.digestSteps = [];
            utterance.digestQueue = Promise.resolve();
            utterance.digestPending = "";
            utterance.contextGeneration = SpeechMenu.#contextGeneration;
            utterance.expectedSurfaces = new Set([...document.querySelectorAll('dialog[open]:not([data-speech-passive])')].slice(-1));
            utterance.voskInitialCandidates = SpeechMenu.#digestCandidates(utterance.digestContext, utterance.digestSurfaceStack);
            utterance.voskInitialFrames = SpeechMenu.#surfaceFrames();
            SpeechMenu.#clearPrimed(utterance);
            SpeechMenu.#emit("speechStreamCommitted", {utteranceId: utterance.id, index, transcript,
                consumedTranscript: utterance.digestTranscript});
            return true;
        });
    }

    static #discardMalformedContinuation(utterance, transcript) {
        const operation = utterance.operation;
        utterance.operation = undefined;
        void operation?.cancel(new Error("Malformed speech continuation."));
        utterance.chainActive = false;
        utterance.digestPending = "";
        utterance.digestTranscript = [utterance.digestTranscript, transcript].filter(Boolean).join(" ");
        utterance.digestDiscardedTail = [utterance.digestDiscardedTail, transcript].filter(Boolean).join(" ");
        utterance.valueCollectors?.clear();
        SpeechMenu.#clearPrimed(utterance);
        SpeechMenu.#emit("speechSegmentSkipped", {utteranceId: utterance.id, transcript,
            consumedTranscript: utterance.digestTranscript, reason: "malformed-continuation", fast: true});
    }

    static #invalidateDigestChain(utterance, transcript, isFinal) {
        SpeechMenu.#reportRecognitionRejection(utterance,
            utterance.recognitionFailureOutcome || "malformed", "malformed-context", transcript);
        const operation = utterance.operation;
        utterance.invalidatingChain = true;
        utterance.releaseFinalResult?.();
        for (const stream of utterance.streamStack || []) {
            if (stream.status === "pending") stream.status = "discarded";
        }
        utterance.chainCanceled = true;
        if(utterance.bufferChain){
            utterance.bufferChain.status='failed';
            SpeechMenu.#commandBuffer?.cancelChain(utterance.bufferChain.id);
        }
        utterance.valueCollectors?.clear();
        SpeechMenu.#clearPrimed(utterance);
        SpeechMenu.#flushCommandFeedback(utterance, false);
        utterance.segmentBarrier = (async () => {
            await (operation ? operation.cancel(new Error("Malformed command chain.")) :
                globalThis.WMOFStateTransactions?.rollback(`speech:${utterance.id}`, new Error("Malformed command chain.")));
            await utterance.digestQueue;
            utterance.releaseFinalResult?.();
            utterance.operation = undefined;
            utterance.digestCompletion = undefined;
            utterance.releaseFinalResult = undefined;
            utterance.digestSteps = [];
            utterance.digestQueue = Promise.resolve();
            utterance.chainActive = false;
            utterance.recognitionAttempt = false;
            utterance.recognitionFailureOutcome = undefined;
            utterance.chainCanceled = false;
            utterance.invalidatingChain = false;
            utterance.chainInvalidated = true;
            utterance.discardUntilCommandHead = true;
            utterance.digestExecutionFailed = false;
            utterance.discardedStreams = (utterance.discardedStreams || 0) + 1;
            utterance.digestTranscript = [utterance.digestTranscript, transcript].filter(Boolean).join(" ");
            utterance.digestDiscardedTail = transcript;
            utterance.digestPending = "";
            // Rebuild from authoritative state after rollback, never from the
            // failed root's projected surfaces or dependent command context.
            utterance.digestContext = undefined;
            utterance.digestSurfaceStack = SpeechMenu.#surfaceFrames();
            utterance.contextGeneration = SpeechMenu.#contextGeneration;
            utterance.expectedSurfaces = new Set(utterance.digestSurfaceStack.map(frame => frame.surface));
            utterance.voskInitialCandidates = SpeechMenu.#availableCandidates();
            utterance.voskInitialFrames = utterance.digestSurfaceStack;
            SpeechMenu.#emit("speechSegmentSkipped", {utteranceId: utterance.id, transcript,
                consumedTranscript: utterance.digestTranscript, reason: "malformed-chain", fast: true});
            if (isFinal && SpeechMenu.#utterance === utterance) {
                utterance.digestFailed = true;
                SpeechMenu.#finishUtterance("malformed-context", false);
                SpeechMenu.#emit("utteranceUnrecognized", {id: utterance.id, transcript,
                    reason: "malformed-context", fast: true});
            }
            return true;
        })();
    }

    static #digestCandidate(utterance, candidate, remainder, isFinal) {
        if (!SpeechMenu.#executionEnabled) return false;
        if (candidate?.chain?.length || candidate?.pending || candidate?.malformedContext) utterance.recognitionAttempt = true;
        utterance.recognitionFailureOutcome = candidate?.pending ? "incomplete" :
            candidate?.malformedContext ? isFinal ? "invalid-value" : "malformed" : undefined;
        // All child commands and value contexts defer their portion to this
        // root. A dependent chain cannot earn partial effects by failing later.
        if (candidate?.malformedContext || (isFinal && candidate?.invalid &&
            [...(utterance.digestSteps || []), ...(candidate.chain || [])]
                .some(step => step.commandElement.hasAttribute("speech-chain-next")))) {
            SpeechMenu.#invalidateDigestChain(utterance, remainder, isFinal);
            return true;
        }
        if (candidate?.kind !== "chain" && !utterance.chainActive) return false;
        if (utterance.digestFailed || utterance.digestCommitted) return true;
        utterance.chainActive = true;
        if (!utterance.operation && globalThis.WMOFStateTransactions?.createOperation) {
            utterance.operation = globalThis.WMOFStateTransactions.createOperation({group:`speech:${utterance.id}:${(utterance.completedStreams || 0) + (utterance.discardedStreams || 0)}`, source:"voice", parentId: utterance.orchestrationEvent?.id});
            const operation = utterance.operation;
            operation.signal.addEventListener("abort", () => {
                if (utterance.operation === operation && !utterance.digestFailed) {
                    utterance.chainCanceled = true;
                    SpeechMenu.#rejectDigest(utterance, "async-operation-cancelled", utterance.digestPending || "");
                }
            }, {once:true});
        }
        SpeechMenu.#clearCandidatePool(utterance);
        const steps = candidate?.chain || [];
        let count = steps.length;
        const last = steps[count - 1];
        // A parameter can still grow: "four" -> "four fifteen". A next
        // command with a complete leading literal word establishes its boundary;
        // a bare/partially decoded value fragment does not.
        if (!isFinal && last && (last.canContinue ||
            (SpeechMenu.#isOpenEndedParameter(last.commandElement) &&
                SpeechMenu.#typedContinuationViable(last.commandElement, last.segmentTranscript, true) !== false)) &&
            (!candidate.pending || !candidate.pending.hasCommandPrefix)) count--;
        if (isFinal && candidate?.invalid && last && SpeechMenu.#isOpenEndedParameter(last.commandElement) &&
            !SpeechMenu.#digestCandidates(last.nextContext, last.nextSurfaceStack).some(element =>
                SpeechMenu.#hasExplicitCommandAnchor(element, candidate.remainder || ""))) count--;
        if (candidate?.dispatchBoundary) count=steps.length;
        if (count && candidate?.ignoredPrefix) {
            utterance.digestTranscript = [utterance.digestTranscript, candidate.ignoredPrefix].filter(Boolean).join(" ");
        }
        for (const step of steps.slice(0, count)) SpeechMenu.#queueDigestStep(utterance, step);
        const consumedWords = steps.slice(0, count).reduce((n, step) =>
            n + step.segmentTranscript.split(" ").length + (step.ignoredBefore?.split(" ").filter(Boolean).length || 0), 0);
        const ignoredWords = candidate?.ignoredPrefix?.split(" ").filter(Boolean).length || 0;
        const tail = remainder.split(" ").filter(Boolean).slice(ignoredWords + consumedWords).join(" ");
        utterance.digestPending = tail;
        if (!isFinal && !count && !utterance.digestSteps.length && candidate?.invalid && last &&
            SpeechMenu.#typedContinuationViable(last.commandElement, remainder) === false) {
            SpeechMenu.#discardMalformedContinuation(utterance, remainder);
            return true;
        }
        if (candidate?.dispatchBoundary && count && tail) {
            SpeechMenu.#commitTerminalStream(utterance);
            void utterance.segmentBarrier.then(accepted => {
                if (!accepted || utterance.digestFailed || utterance.chainCanceled || utterance.sessionGeneration!==SpeechMenu.#sessionGeneration) return;
                // Availability is authoritative only after the action settles.
                utterance.digestSurfaceStack=SpeechMenu.#surfaceFrames();
                utterance.digestContext=utterance.digestSurfaceStack.at(-1)?.context;
                return SpeechMenu.#utterance===utterance
                    ? SpeechMenu.#handleLiveTranscript(utterance, utterance.transcript, utterance.digestIsFinal, true)
                    : utterance.digestIsFinal ? SpeechMenu.#handleCompletedTranscript(utterance,utterance.transcript) : undefined;
            });
            return true;
        }
        // Interim recognition is revisable: keep unmatched head/tail text pending.
        // The final digest validation decides whether the utterance is accepted or rejected.
        if (isFinal) {
            if (tail || candidate?.invalid) {
                if (count) {
                    // Valid segments have earned their effects. Reject only
                    // the unfinished suffix after those segments settle.
                    SpeechMenu.#commitTerminalStream(utterance);
                    if (SpeechMenu.#utterance === utterance) SpeechMenu.#finishUtterance("invalid-final-segment", false);
                    void utterance.segmentBarrier.then(() => SpeechMenu.#rejectDigest(utterance, "no-candidates", tail || remainder));
                } else SpeechMenu.#rejectDigest(utterance, "no-candidates", tail || remainder);
            }
            else {
                utterance.committed = true;
                utterance.digestCommitted = true;
                SpeechMenu.#clearPrimed(utterance);
                if (SpeechMenu.#utterance === utterance) SpeechMenu.#finishUtterance("digested", false);
                void SpeechMenu.#completeDigest(utterance).then(accepted => {
                    if (accepted) SpeechMenu.#emit("utteranceCommitted", {id: utterance.id, transcript: utterance.transcript});
                });
            }
        }
        else if (count && count === steps.length && !last.canContinue &&
            !last.commandElement.hasAttribute("speech-chain-next") &&
            !last.commandElement.hasAttribute("speech-chain-surface") &&
            !last.commandElement.hasAttribute("speech-chain-transition")) {
            SpeechMenu.#commitTerminalStream(utterance);
            if (tail) {
                void utterance.segmentBarrier.then(accepted => {
                    if (accepted && SpeechMenu.#utterance === utterance &&
                        !utterance.digestFailed && !utterance.digestCommitted)
                        return SpeechMenu.#handleLiveTranscript(utterance, utterance.transcript, false, true);
                });
            }
        }
        return true;
    }

    static async #executeCommandChain(
        candidate,
        utterance
    ) {
        const steps =
            candidate
                ?.chain || [];

        if (
            !steps.length ||
            !utterance
        ) {
            return false;
        }

        if (SpeechMenu.#executionEnabled) {
            // A silence boundary is a final command boundary too. Use the
            // same transaction settlement as the recognizer's final decode.
            utterance.chainActive = true;
            utterance.digestCommitted = true;
            for (const step of steps) SpeechMenu.#queueDigestStep(utterance, step);
            return SpeechMenu.#completeDigest(utterance);
        }

        utterance.commandChainExecuting =
            true;

        const startedAt =
            utterance.wallStartedAt;

        try {
            for (const step of steps) {
                const committed =
                    await SpeechMenu
                        .#processElement(
                            step.commandElement,
                            step.segmentTranscript ||
                                step.transcript,
                            utterance.id,
                            step.speechMenuElement,
                            SpeechMenu
                                .#shouldExecuteElement(
                                    step
                                        .commandElement
                                ),
                            undefined,
                            startedAt,
                            true,
                            false
                        );

                if (!committed) {
                    return false;
                }
            }

            return true;
        }
        finally {
            utterance.commandChainExecuting =
                false;
        }
    }

    static async #commitUtterance(
        utterance
    ) {
        const candidate =
            SpeechMenu
                .#exactCandidate(
                    utterance
                );

        if (
            !utterance ||
            utterance.committed ||
            utterance.committing ||
            utterance.contextGeneration !==
                SpeechMenu.#contextGeneration ||
            !candidate
        ) {
            return false;
        }

        utterance.committing =
            true;

        const transcript =
            utterance.transcript;

        SpeechMenu
            .#cancelCandidateWork(
                utterance
            );

        const repeatable =
            SpeechMenu
                .#candidateIsRepeatable(
                    candidate
                );

        /*
         * Repeatable terminal commands stay on the live Sherpa utterance.
         * A measured pause opens the next logical stream, allowing
         * "faster ... faster" without a recognizer restart. Other
         * terminal commands retain the existing hard stream cut.
         */
        if (!repeatable) {
            SpeechMenu.#stopLiveRecognition(
                utterance,
                false
            );
        }

        let committed =
            false;

        try {
            committed =
                Boolean(
                    candidate.kind ===
                        "chain"
                        ? await SpeechMenu
                            .#executeCommandChain(
                                candidate,
                                utterance
                            )
                        : await SpeechMenu
                            .#processElement(
                                candidate
                                    .commandElement,
                                transcript,
                                utterance.id,
                                candidate
                                    .speechMenuElement,
                                SpeechMenu
                                    .#shouldExecuteElement(
                                        candidate
                                            .commandElement
                                    )
                            )
                );

            if (committed) {
                if (repeatable) {
                    const stream =
                        SpeechMenu
                            .#recognitionStreamHead(
                                utterance
                            );

                    if (stream) {
                        stream.status =
                            "command";
                        stream.exact =
                            true;
                        stream.canContinue =
                            false;
                        stream.repeatable =
                            true;
                        stream.transcript =
                            transcript;
                        stream.committedTranscript =
                            transcript;
                        stream.candidateCount =
                            1;
                    }

                    utterance.hadCommittedCommand =
                        true;

                    SpeechMenu
                        .#clearCandidatePool(
                            utterance
                        );

                    SpeechMenu.#emit(
                        "utteranceCommitted",
                        {
                            id:
                                utterance.id,
                            transcript,
                            streamId:
                                stream?.id,
                            stream:
                                true,
                            repeatable:
                                true
                        }
                    );
                }
                else {
                    SpeechMenu
                        .#resolvePendingStreamsAsContinuation(
                            utterance
                        );

                    utterance.committed =
                        true;

                    SpeechMenu
                        .#clearCandidatePool(
                            utterance
                        );

                    SpeechMenu.#emit(
                        "utteranceCommitted",
                        {
                            id:
                                utterance.id,
                            transcript
                        }
                    );
                }
            }

            return committed;
        }
        finally {
            utterance.committing =
                false;
        }
    }

    static #terminalPrefixRecovery(
        transcript
    ) {
        const spoken =
            SpeechMenu
                .#normalizeTranscript(
                    transcript
                );

        if (
            spoken.length < 4 ||
            spoken.includes(
                " "
            )
        ) {
            return undefined;
        }

        const matches = [];

        for (
            const element of
            SpeechMenu
                .#availableCandidates()
        ) {
            const pattern =
                element.getAttribute(
                    "speech-pattern"
                );

            if (!pattern) {
                continue;
            }

            for (
                const phrase of
                SpeechMenu
                    .#expandRegexSource(
                        pattern
                    )
            ) {
                const canonical =
                    SpeechMenu
                        .#normalizeTranscript(
                            phrase
                        );

                if (
                    !canonical ||
                    canonical.includes(
                        " "
                    ) ||
                    canonical ===
                        spoken ||
                    !canonical.startsWith(
                        spoken
                    ) ||
                    spoken.length * 3 <
                        canonical.length * 2
                ) {
                    continue;
                }

                matches.push({
                    element,
                    phrase:
                        canonical
                });
            }
        }

        if (
            matches.length !==
                1
        ) {
            return undefined;
        }

        return matches[0];
    }

    static async #handleCompletedTranscript(
        utterance,
        transcript
    ) {
        utterance?.releaseFinalResult?.();
        if (utterance?.bargeInBarrier) await utterance.bargeInBarrier;
        if (utterance?.segmentBarrier) {
            // Accept independent final-only results before waiting for state work.
            // Continue final settlement afterward so the logical owner is closed.
            await SpeechMenu.#queueIndependentTail(utterance,transcript,true);
            await utterance.segmentBarrier;
        }
        if (
            !utterance ||
            utterance.digestFailed ||
            utterance.contextGeneration !==
                SpeechMenu.#contextGeneration
        ) {
            return;
        }

        utterance.releaseFinalResult?.();
        SpeechMenu
            .#clearCandidatePool(
                utterance
            );

        utterance.transcript =
            transcript;

        SpeechMenu.#emit(
            "utteranceTranscriptChanged",
            {
                id:
                    utterance.id,
                transcript,
                isFinal: true
            }
        );

        SpeechMenu.#emit(
            "utteranceTranscribed",
            {
                id:
                    utterance.id,
                transcript,
                live: false
            }
        );

        if (SpeechMenu.#executionEnabled) {
            utterance.digestIsFinal = true;
            // The final decoder may revise discarded background words. Re-anchor
            // on the already consumed command, rather than the old noise count.
            const words = SpeechMenu.#normalizeTranscript(transcript).split(" ").filter(Boolean);
            const consumed = utterance.digestTranscript?.split(" ").filter(Boolean) || [];
            if (consumed.length) {
                const offset = words.findIndex((word, start) => consumed.every((part, index) => words[start + index] === part));
                if (offset >= 0) transcript = words.slice(offset).join(" ");
            }
            let remaining = SpeechMenu.#digestRemainder(utterance, transcript);
            if (remaining === undefined) {
                SpeechMenu.#rejectDigest(utterance, "consumed-prefix-revised", transcript);
                return;
            }
            if (!remaining && utterance.completedStreams) {
                utterance.committed = true;
                if (SpeechMenu.#utterance === utterance) SpeechMenu.#finishUtterance("terminal-streams-complete", false);
                return;
            }
            const pool = await SpeechMenu.#refreshCandidatePool(utterance, remaining);
            transcript = SpeechMenu.#discardPlannedPrefix(utterance, pool[0], transcript, true);
            utterance.transcript = transcript;
            remaining = SpeechMenu.#digestRemainder(utterance, transcript);
            if (SpeechMenu.#digestCandidate(utterance, pool[0], remaining, true)) return;
            if (!pool.some(candidate => candidate.exact)) {
                SpeechMenu.#rejectDigest(utterance, "invalid-final-segment", remaining);
                return;
            }
        }

        const streamResult =
            await SpeechMenu
                .#classifyRecognitionStreamHead(
                    utterance,
                    transcript
                );

        if (
            streamResult
                ?.terminal
        ) {
            const streamMatched =
                await SpeechMenu
                    .#commitRecognitionStream(
                        utterance,
                        streamResult
                            .stream,
                        streamResult
                            .exact
                    );

            if (streamMatched) {
                return;
            }
        }

        let matched =
            await SpeechMenu.#processTranscript(
                transcript,
                utterance.id,
                SpeechMenu.#executionEnabled
            );

        if (matched) {
            SpeechMenu
                .#resolvePendingStreamsAsContinuation(
                    utterance
                );
        }

        if (!matched) {
            SpeechMenu.#reportRecognitionRejection(utterance, "unrecognized", "no-command", transcript);
            const recovery =
                SpeechMenu
                    .#terminalPrefixRecovery(
                        transcript
                    );

            if (recovery) {
                SpeechMenu.#emit(
                    "speechTerminalPrefixRecovered",
                    {
                        utteranceId:
                            utterance.id,
                        observed:
                            transcript,
                        canonical:
                            recovery.phrase,
                        commandElement:
                            recovery.element
                    }
                );

                matched =
                    await SpeechMenu
                        .#processElement(
                            recovery.element,
                            recovery.phrase,
                            utterance.id,
                            SpeechMenu
                                .#candidateMenu(
                                    recovery.element
                                ),
                            SpeechMenu
                                .#shouldExecuteElement(
                                    recovery.element
                                )
                        );

                if (matched) {
                    SpeechMenu
                        .#resolvePendingStreamsAsContinuation(
                            utterance
                        );
                }
            }
        }

        if (!matched) {
            SpeechMenu.#emit(
                "utteranceUnrecognized",
                {
                    id:
                        utterance.id,
                    transcript
                }
            );
        }
    }

    static #stripSynthesizedSpeech(value) {
        let transcript = SpeechMenu.#normalizeTranscript(value);
        if (!transcript || !SpeechMenu.#synthesizedSpeech.size) return transcript;

        const now = performance.now();
        const phrases = [];
        for (const [id, entry] of SpeechMenu.#synthesizedSpeech) {
            if (entry.expiresAt !== Infinity && entry.expiresAt <= now) {
                clearTimeout(entry.timer);
                SpeechMenu.#synthesizedSpeech.delete(id);
                continue;
            }
            phrases.push(entry.text);
        }

        // ASR may shorten a word from our own announcement to a complete
        // command: "Login successful ..." became "log" on the Pixel. Catch
        // that single-word echo before incremental digestion can open a UI.
        // Keep other words/complete barge-in commands available to the planner.
        const echoWords = transcript.split(" ").filter(word => word && word !== "unk");
        if (echoWords.length === 1 && phrases.some(phrase =>
            phrase.split(" ").some(word => word === echoWords[0] ||
                (echoWords[0].length >= 3 && word.startsWith(echoWords[0]))))) return "";

        // Prefer exact suppression, then tolerate partial/imperfect ASR while
        // the corresponding synthesized announcement remains active.
        phrases.sort((a, b) => b.length - a.length);
        for (const phrase of phrases) {
            const escaped = phrase.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&");
            transcript = transcript.replace(new RegExp("(?:^|\\s)" + escaped + "(?=\\s|$)", "g"), " ")
                .replace(/\s+/g, " ").trim();
            if (!transcript) return "";
        }

        const editDistance = (a, b) => {
            const row = Array.from({length: b.length + 1}, (_, i) => i);
            for (let i = 1; i <= a.length; i++) {
                let diagonal = row[0]; row[0] = i;
                for (let j = 1; j <= b.length; j++) {
                    const above = row[j];
                    row[j] = Math.min(row[j] + 1, row[j - 1] + 1,
                        diagonal + (a[i - 1] === b[j - 1] ? 0 : 1));
                    diagonal = above;
                }
            }
            return row[b.length];
        };
        const similarWord = (a, b) => a === b ||
            (Math.min(a.length, b.length) >= 4 &&
             editDistance(a, b) <= Math.max(1, Math.floor(Math.max(a.length, b.length) * 0.34)));

        let words = transcript.split(" ").filter(Boolean);
        for (const phrase of phrases) {
            const expected = phrase.split(" ").filter(Boolean);
            let best;
            for (let start = 0; start < words.length; start++) {
                for (let length = 2; length <= Math.min(words.length - start, expected.length); length++) {
                    for (let offset = 0; offset <= expected.length - length; offset++) {
                        let matches = 0;
                        for (let i = 0; i < length; i++)
                            if (similarWord(words[start + i], expected[offset + i])) matches++;
                        const ratio = matches / length;
                        if (matches >= 2 && ratio >= 0.67 &&
                            (!best || length > best.length || (length === best.length && ratio > best.ratio)))
                            best = {start, length, ratio};
                    }
                }
            }
            if (best) words.splice(best.start, best.length);
        }
        return words.join(" ");
    }

    static #activeSynthesizedPhrases() {
        const now =
            performance.now();
        const phrases = [];

        for (
            const [
                id,
                entry
            ] of SpeechMenu
                .#synthesizedSpeech
        ) {
            if (
                entry.expiresAt !==
                    Infinity &&
                entry.expiresAt <= now
            ) {
                clearTimeout(
                    entry.timer
                );
                SpeechMenu
                    .#synthesizedSpeech
                    .delete(id);
                continue;
            }

            phrases.push(
                entry.text
            );
        }

        return phrases;
    }

    static async #recoverBargeInTail(
        utterance,
        transcript,
        signal
    ) {
        if (
            !SpeechMenu
                .synthesizedSpeechActive
        ) {
            return undefined;
        }

        const normalized =
            SpeechMenu
                .#normalizeTranscript(
                    transcript
                );
        const words =
            normalized
                .split(" ")
                .filter(Boolean);

        if (words.length < 2) {
            return undefined;
        }

        const synthesized =
            SpeechMenu
                .#activeSynthesizedPhrases();

        for (
            let index = 1;
            index < words.length;
            index++
        ) {
            if (signal?.aborted) {
                return undefined;
            }

            const tail =
                words
                    .slice(index)
                    .join(" ");

            if (
                synthesized.some(
                    phrase =>
                        phrase === tail ||
                        phrase.endsWith(
                            " " + tail
                        )
                )
            ) {
                continue;
            }

            const probe = {
                id:
                    utterance.id,
                candidatePool: [],
                lastExactCandidate:
                    undefined
            };
            const pool =
                await SpeechMenu
                    .#refreshCandidatePool(
                        probe,
                        tail,
                        signal
                    );

            if (signal?.aborted) {
                return undefined;
            }

            const exact =
                SpeechMenu
                    .#exactCandidate(
                        probe
                    );

            if (
                exact &&
                !exact.continuation
            ) {
                return {
                    transcript:
                        tail,
                    candidate:
                        exact,
                    pool
                };
            }
        }

        return undefined;
    }

    static #normalizeTranscript(value) {
        return String(value || "")
            .toLocaleLowerCase()
            .trim()
            .replace(
                /(\d)\.(?=\d)/g,
                "$1\uFFFF"
            )
            .replace(
                /[^\p{L}\p{N}\s:\uFFFF]/gu,
                " "
            )
            .replace(
                /\uFFFF/g,
                "."
            )
            .replace(
                /\s+/g,
                " "
            )
            .trim();
    }

    static #compactTranscript(value) {
        return SpeechMenu
            .#normalizeTranscript(
                value
            )
            .replace(
                /\s+/g,
                ""
            );
    }

    static #whitespaceTolerantSource(
        source
    ) {
        const text =
            String(source || "");

        let result = "";
        let escaped = false;
        let characterClass = false;

        for (
            let index = 0;
            index < text.length;
            index++
        ) {
            const character =
                text[index];

            if (escaped) {
                result +=
                    character;
                escaped = false;
                continue;
            }

            if (character === "\\") {
                result +=
                    character;
                escaped = true;
                continue;
            }

            if (character === "[") {
                characterClass =
                    true;
                result +=
                    character;
                continue;
            }

            if (
                character === "]" &&
                characterClass
            ) {
                characterClass =
                    false;
                result +=
                    character;
                continue;
            }

            if (
                !characterClass &&
                /\s/.test(
                    character
                )
            ) {
                result +=
                    "\\s*";

                while (
                    index + 1 <
                        text.length &&
                    /\s/.test(
                        text[
                            index + 1
                        ]
                    )
                ) {
                    index++;
                }

                continue;
            }

            result +=
                character;
        }

        return result;
    }

    static #compactPrefixRemainder(
        text,
        compactPrefix
    ) {
        const normalized =
            SpeechMenu
                .#normalizeTranscript(
                    text
                );

        const target =
            String(
                compactPrefix ||
                ""
            );

        if (!target) {
            return undefined;
        }

        let compactIndex = 0;

        for (
            let index = 0;
            index < normalized.length;
            index++
        ) {
            const character =
                normalized[index];

            if (/\s/.test(character)) {
                continue;
            }

            if (
                character !==
                target[
                    compactIndex
                ]
            ) {
                return undefined;
            }

            compactIndex++;

            if (
                compactIndex ===
                target.length
            ) {
                return normalized
                    .slice(
                        index + 1
                    )
                    .trim();
            }
        }

        return undefined;
    }

    static #candidateAllowsCorrection(
        element,
        correction
    ) {
        const normal =
            element.speechPattern;

        const compact =
            element.speechCompactPattern;

        const test =
            value => {
                for (
                    const regex of
                    [normal, compact]
                ) {
                    if (!regex) continue;
                    regex.lastIndex = 0;

                    if (
                        regex.test(
                            value
                        )
                    ) {
                        return true;
                    }
                }

                return false;
            };

        if (
            correction.matchType ===
                "exact"
        ) {
            return test(
                correction.canonical
            );
        }

        return (
            test(
                correction.canonical +
                " value"
            ) ||
            SpeechMenu
                .#expandRegexSource(
                    element.getAttribute(
                        "speech-pattern"
                    ) ||
                    ""
                )
                .some(
                    phrase =>
                        SpeechMenu
                            .#compactTranscript(
                                phrase.replace(
                                    /<[^>]+>/g,
                                    ""
                                )
                            )
                            .startsWith(
                                correction
                                    .canonicalCompact
                            )
                )
        );
    }

    static #applyCorrection(
        element,
        text
    ) {
        const transcript =
            SpeechMenu
                .#normalizeTranscript(
                    text
                );

        const compact =
            SpeechMenu
                .#compactTranscript(
                    transcript
                );

        for (
            const correction of
            [
                ...SpeechMenu
                    .#builtInCorrections,
                ...SpeechMenu
                    .#corrections
            ]
        ) {
            if (
                !SpeechMenu
                    .#candidateAllowsCorrection(
                        element,
                        correction
                    )
            ) {
                continue;
            }

            if (
                correction.matchType ===
                    "exact"
            ) {
                if (
                    compact !==
                    correction
                        .observedCompact
                ) {
                    continue;
                }

                return {
                    correction,
                    original:
                        transcript,
                    corrected:
                        correction
                            .canonical
                };
            }

            const remainder =
                SpeechMenu
                    .#compactPrefixRemainder(
                        transcript,
                        correction
                            .observedCompact
                    );

            if (
                remainder ===
                    undefined
            ) {
                continue;
            }

            return {
                correction,
                original:
                    transcript,
                corrected:
                    SpeechMenu
                        .#normalizeTranscript(
                            correction
                                .canonical +
                            (
                                remainder
                                    ? " " +
                                        remainder
                                    : ""
                            )
                        )
            };
        }

        return undefined;
    }

    static #test(regex, text) {
        regex.lastIndex = 0;
        return regex.test(text);
    }

    static #recognitionStreamHead(
        utterance
    ) {
        const stack =
            utterance
                ?.streamStack;

        return Array.isArray(
            stack
        ) &&
        stack.length
            ? stack[
                stack.length - 1
            ]
            : undefined;
    }

    static #pushRecognitionStream(
        utterance,
        pauseMilliseconds,
        source,
        now = performance.now()
    ) {
        if (!utterance) {
            return undefined;
        }

        const current =
            SpeechMenu
                .#recognitionStreamHead(
                    utterance
                );
        const baseTranscript =
            SpeechMenu
                .#normalizeTranscript(
                    current?.status ===
                        "command" &&
                    current?.repeatable
                        ? (
                            current
                                .committedTranscript ||
                            utterance
                                .transcript
                        )
                        : utterance
                            .transcript
                );

        if (!baseTranscript) {
            return undefined;
        }

        if (
            current &&
            current.status ===
                "pending" &&
            current.baseTranscript ===
                baseTranscript
        ) {
            current.pauseMilliseconds =
                Math.round(
                    pauseMilliseconds
                );

            return current;
        }

        const wallStartedAt =
            new Date(
                performance.timeOrigin +
                now
            )
                .toISOString();

        const stream = {
            timingKind: utterance.discardUntilCommandHead ? "discarded" :
                utterance.completedStreams && !utterance.chainActive && !utterance.digestPending
                    ? "separation" : "continuation",
            id:
                ++utterance
                    .streamSequence,
            baseTranscript,
            transcript: "",
            pauseMilliseconds:
                Math.max(
                    0,
                    Math.round(
                        Number(
                            pauseMilliseconds
                        ) ||
                        0
                    )
                ),
            source:
                String(
                    source ||
                    "speech"
                ),
            startedAt:
                now,
            wallStartedAt,
            status:
                "pending",
            exact:
                false,
            canContinue:
                false,
            repeatable:
                false,
            committedTranscript:
                "",
            candidateCount:
                0
        };

        utterance
            .streamStack
            .push(
                stream
            );

        if (
            utterance
                .streamStack
                .length >
            8
        ) {
            utterance
                .streamStack
                .splice(
                    1,
                    utterance
                        .streamStack
                        .length -
                        8
                );
        }

        SpeechMenu.#emit(
            "speechStreamPushed",
            {
                utteranceId:
                    utterance.id,
                streamId:
                    stream.id,
                pauseMilliseconds:
                    stream.pauseMilliseconds,
                source:
                    stream.source,
                baseTranscript
            }
        );

        return stream;
    }

    static #candidateIsRepeatable(
        candidate
    ) {
        return Boolean(
            candidate
                ?.commandElement
                ?.hasAttribute?.(
                    "speech-repeatable"
                )
        );
    }

    static #repeatableStreamHead(
        utterance
    ) {
        const stream =
            SpeechMenu
                .#recognitionStreamHead(
                    utterance
                );

        return (
            stream?.status ===
                "command" &&
            stream?.repeatable ===
                true
        )
            ? stream
            : undefined;
    }

    static #streamRemainder(
        baseTranscript,
        fullTranscript
    ) {
        const base =
            SpeechMenu
                .#normalizeTranscript(
                    baseTranscript
                );
        const full =
            SpeechMenu
                .#normalizeTranscript(
                    fullTranscript
                );

        if (!base) {
            return full;
        }

        if (full === base) {
            return "";
        }

        const prefix =
            base + " ";

        if (
            !full.startsWith(
                prefix
            )
        ) {
            return undefined;
        }

        return full
            .slice(
                prefix.length
            )
            .trim();
    }

    static async #classifyRecognitionStreamHead(
        utterance,
        fullTranscript,
        signal
    ) {
        const stream =
            SpeechMenu
                .#recognitionStreamHead(
                    utterance
                );

        if (
            !stream ||
            stream.source ===
                "initial" ||
            stream.status ===
                "separation" ||
            stream.status ===
                "continuation" ||
            stream.status ===
                "command"
        ) {
            return undefined;
        }

        const text =
            SpeechMenu
                .#streamRemainder(
                    stream
                        .baseTranscript,
                    fullTranscript
                );

        if (text === undefined) {
            stream.status =
                "revised";

            return {
                stream,
                viable: false,
                terminal: false
            };
        }

        if (!text) {
            return {
                stream,
                viable: true,
                terminal: false
            };
        }

        stream.transcript =
            text;

        const probe = {
            id:
                utterance.id,
            candidatePool: [],
            lastExactCandidate:
                undefined
        };

        const pool =
            await SpeechMenu
                .#refreshCandidatePool(
                    probe,
                    text,
                    signal
                );

        if (signal?.aborted) {
            return undefined;
        }

        const exact =
            SpeechMenu
                .#exactCandidate(
                    probe
                );
        const canContinue =
            pool.some(
                candidate =>
                    candidate
                        .continuation
            );

        stream.exact =
            Boolean(exact);
        stream.canContinue =
            canContinue;
        stream.candidateCount =
            pool.length;
        stream.status =
            pool.length
                ? "active"
                : "pending";

        return {
            stream,
            pool,
            exact,
            viable:
                pool.length > 0,
            terminal:
                Boolean(
                    exact &&
                    !canContinue
                )
        };
    }

    static #resolvePendingStreamsAsContinuation(
        utterance
    ) {
        let observed =
            false;

        for (
            const stream of
                utterance
                    ?.streamStack ||
                []
        ) {
            if (
                stream.source ===
                    "initial" ||
                stream.status ===
                    "continuation" ||
                stream.status ===
                    "separation" ||
                stream.status === "discarded" ||
                !stream
                    .pauseMilliseconds
            ) {
                continue;
            }

            stream.status = stream.timingKind || "continuation";
            if (stream.status === "discarded") continue;

            observed = (stream.status === "separation"
                ? SpeechMenu.#observeStreamSeparation(stream.pauseMilliseconds, stream.source)
                : SpeechMenu.#observeContinuationPause(
                        stream
                            .pauseMilliseconds,
                        stream
                            .source
                    )) ||
                observed;
        }

        return observed;
    }

    static #observeStreamSeparation(
        milliseconds,
        source
    ) {
        const accepted =
            SpeechMenu
                .#adaptiveTiming
                ?.observeStreamSeparation(
                    milliseconds,
                    {
                        source
                    }
                );

        if (accepted) {
            SpeechMenu.#emit(
                "speechTimingChanged",
                {
                    reason:
                        "stream-separation",
                    source,
                    pauseMilliseconds:
                        Math.round(
                            milliseconds
                        ),
                    snapshot:
                        SpeechMenu
                            .speechTimingSnapshot
                }
            );
        }

        return Boolean(
            accepted
        );
    }

    static async #commitRecognitionStream(
        utterance,
        stream,
        candidate
    ) {
        if (
            !utterance ||
            !stream ||
            !candidate ||
            utterance.committed ||
            utterance.committing ||
            utterance.contextGeneration !==
                SpeechMenu.#contextGeneration
        ) {
            return false;
        }

        utterance.committing =
            true;

        SpeechMenu
            .#cancelCandidateWork(
                utterance
            );

        const repeatable =
            SpeechMenu
                .#candidateIsRepeatable(
                    candidate
                );

        if (
            !repeatable &&
            SpeechMenu
                .#utterance ===
            utterance
        ) {
            SpeechMenu
                .#stopLiveRecognition(
                    utterance,
                    false
                );
        }

        let committed =
            false;

        try {
            committed =
                Boolean(
                    await SpeechMenu
                        .#processElement(
                            candidate
                                .commandElement,
                            stream
                                .transcript,
                            utterance.id,
                            candidate
                                .speechMenuElement,
                            SpeechMenu
                                .#shouldExecuteElement(
                                    candidate
                                        .commandElement
                                ),
                            undefined,
                            stream
                                .wallStartedAt
                        )
                );

            if (committed) {
                stream.status =
                    repeatable
                        ? "command"
                        : "separation";
                stream.repeatable =
                    repeatable;
                stream.exact =
                    true;
                stream.canContinue =
                    false;
                stream.committedTranscript =
                    SpeechMenu
                        .#normalizeTranscript(
                            utterance
                                .transcript
                        );
                utterance.hadCommittedCommand =
                    true;

                if (!repeatable) {
                    utterance.committed =
                        true;
                }

                SpeechMenu
                    .#observeStreamSeparation(
                        stream
                            .pauseMilliseconds,
                        stream
                            .source
                    );

                SpeechMenu
                    .#clearCandidatePool(
                        utterance
                    );

                SpeechMenu.#emit(
                    "utteranceCommitted",
                    {
                        id:
                            utterance.id,
                        transcript:
                            stream
                                .transcript,
                        streamId:
                            stream.id,
                        stream:
                            true,
                        repeatable
                    }
                );
            }

            return committed;
        }
        finally {
            utterance.committing =
                false;
        }
    }

    static #continuationPauseBoundaryMilliseconds() {
        const adaptive =
            Number(
                SpeechMenu
                    .#adaptiveTiming
                    ?.continuationPauseBoundaryMilliseconds
            );

        return Number.isFinite(
            adaptive
        )
            ? adaptive
            : SpeechMenu
                .#vadMinimumSilenceMilliseconds;
    }

    static #continuationDispatchDelayMilliseconds() {
        const adaptive =
            Number(
                SpeechMenu
                    .#adaptiveTiming
                    ?.continuationDispatchDelayMilliseconds
            );

        return Number.isFinite(
            adaptive
        )
            ? adaptive
            : Math.max(
                0,
                SpeechMenu
                    .#continuationSilenceTimeout -
                SpeechMenu
                    .#vadMinimumSilenceMilliseconds
            );
    }

    static #continuationGraceMilliseconds() {
        return (
            SpeechMenu
                .#continuationPauseBoundaryMilliseconds() +
            SpeechMenu
                .#continuationDispatchDelayMilliseconds()
        );
    }

    static #streamSeparationMilliseconds() {
        const adaptive =
            Number(
                SpeechMenu
                    .#adaptiveTiming
                    ?.streamSeparationMilliseconds
            );

        return Number.isFinite(
            adaptive
        )
            ? adaptive
            : SpeechMenu
                .#continuationSilenceTimeout;
    }

    static #observeContinuationPause(
        milliseconds,
        source
    ) {
        const accepted =
            SpeechMenu
                .#adaptiveTiming
                ?.observeContinuationPause(
                    milliseconds,
                    {
                        source
                    }
                );

        if (accepted) {
            SpeechMenu.#emit(
                "speechTimingChanged",
                {
                    reason:
                        "continuation-pause",
                    source,
                    pauseMilliseconds:
                        Math.round(
                            milliseconds
                        ),
                    snapshot:
                        SpeechMenu
                            .speechTimingSnapshot
                }
            );
        }

        return Boolean(
            accepted
        );
    }

    static #cancelContinuationPause(
        utterance
    ) {
        if (!utterance) {
            return false;
        }
        utterance.continuation?.cancelSilence();

        if (
            utterance
                .continuationPauseTimer !==
            undefined
        ) {
            clearTimeout(
                utterance
                    .continuationPauseTimer
            );
        }

        utterance
            .continuationPauseTimer =
            undefined;
        utterance
            .continuationPauseStartedAt =
            undefined;

        return true;
    }

    static #armContinuationPauseDeadline(
        utterance
    ) {
        if (!utterance) {
            return false;
        }

        if (
            utterance
                .continuationPauseTimer !==
            undefined
        ) {
            clearTimeout(
                utterance
                    .continuationPauseTimer
            );
        }

        const startedAt =
            Number(
                utterance
                    .continuationPauseStartedAt
            );
        const elapsed =
            Number.isFinite(
                startedAt
            )
                ? Math.max(
                    0,
                    performance.now() -
                        startedAt
                )
                : 0;
        const repeatable =
            SpeechMenu
                .#repeatableStreamHead(
                    utterance
                );
        const pauseBoundaryMilliseconds =
            repeatable
                ? SpeechMenu
                    .#streamSeparationMilliseconds()
                : SpeechMenu
                    .#continuationPauseBoundaryMilliseconds();
        const dispatchDelayMilliseconds =
            repeatable
                ? 0
                : SpeechMenu
                    .#continuationDispatchDelayMilliseconds();
        const dispatchAtMilliseconds = pauseBoundaryMilliseconds + dispatchDelayMilliseconds;
        const delay =
            Math.max(
                0,
                dispatchAtMilliseconds -
                    elapsed
            );

        utterance
            .continuationPauseTimer =
            SpeechMenu.#continuationSession(utterance).armSilence(delay,
                () => {
                    utterance
                        .continuationPauseTimer =
                        undefined;

                    if(SpeechMenu.#recognizerBackend==="web-speech" && SpeechMenu.#recognizer?.speechActive)return;

                    if (
                        SpeechMenu.#stopped ||
                        SpeechMenu.#utterance !==
                            utterance ||
                        utterance.committed ||
                        utterance.committing ||
                        !SpeechMenu
                            .#hasOpenContinuation(
                                utterance
                            )
                    ) {
                        return;
                    }

                    if (
                        SpeechMenu
                            .#repeatableStreamHead(
                                utterance
                            )
                    ) {
                        SpeechMenu
                            .#finishUtterance(
                                "repeatable-silence",
                                false
                            );
                        return;
                    }

                    // Silence ends collection, but the last partial may still
                    // omit the final word. Drain the recognizer before settling
                    // the chain, including a pending value or confirmation.
                    SpeechMenu.#finishUtterance("candidate-silence", true);
                }
            );

        return true;
    }

    static #cancelCandidateWork(
        utterance
    ) {
        if (
            utterance
                ?.candidateCommitTimer !==
            undefined
        ) {
            clearTimeout(
                utterance
                    .candidateCommitTimer
            );

            utterance.candidateCommitTimer =
                undefined;
        }

        const controller =
            utterance
                ?.candidatePoolController;

        if (
            controller &&
            !controller.signal.aborted
        ) {
            controller.abort();
        }

        if (utterance) {
            utterance.candidatePoolController =
                undefined;
        }
    }

    static #clearCandidatePool(
        utterance
    ) {
        if (!utterance) return;

        SpeechMenu
            .#cancelCandidateWork(
                utterance
            );
        SpeechMenu
            .#cancelContinuationPause(
                utterance
            );

        if (
            utterance
                .candidateHardCommitTimer !==
            undefined
        ) {
            clearTimeout(
                utterance
                    .candidateHardCommitTimer
            );

            utterance.candidateHardCommitTimer =
                undefined;
        }

        utterance.candidateHardCommitAt =
            undefined;
        utterance.lastExactCandidate =
            undefined;
        utterance.candidatePool = [];
    }

    static #exactCandidate(
        utterance
    ) {
        return utterance
            ?.candidatePool
            ?.find(
                candidate =>
                    candidate.exact
            );
    }

    static #hasCompetingContinuation(
        utterance,
        exactCandidate
    ) {
        const exactIsSystem =
            SpeechMenu
                .#effectiveModal(
                    exactCandidate
                        ?.commandElement
                ) ===
                "system";

        return Boolean(
            utterance
                ?.candidatePool
                ?.some(
                    candidate =>
                        candidate !==
                            exactCandidate &&
                        candidate
                            .continuation &&
                        (
                            !exactIsSystem ||
                            SpeechMenu
                                .#effectiveModal(
                                    candidate
                                        .commandElement
                                ) ===
                                "system"
                        )
                )
        );
    }

    static #hasOpenContinuation(
        utterance
    ) {
        if (utterance?.completedStreams || utterance?.discardedStreams || utterance?.digestDiscardedTail) return true;
        if (utterance?.chainActive && !utterance.digestFailed) return true;
        if (utterance?.digestPending || utterance?.candidatePool?.some(candidate => candidate.continuation || candidate.pending)) return true;
        const exactCandidate =
            SpeechMenu
                .#exactCandidate(
                    utterance
                );
        const streamHead =
            SpeechMenu
                .#recognitionStreamHead(
                    utterance
                );

        return Boolean(
            (
                streamHead &&
                streamHead.status ===
                    "command" &&
                streamHead.repeatable ===
                    true
            ) ||
            (
                streamHead &&
                streamHead.source !==
                    "initial" &&
                (
                    streamHead.status ===
                        "pending" ||
                    streamHead.canContinue
                )
            ) ||
            exactCandidate
                ?.continuation ||
            (
                !exactCandidate &&
                utterance
                    ?.candidatePool
                    ?.length &&
                utterance
                    .lastExactCandidate
            )
        );
    }

    static #commitHeldCandidate(
        utterance
    ) {
        if (
            !utterance ||
            utterance.committed ||
            utterance.committing
        ) {
            return false;
        }

        const candidate =
            SpeechMenu
                .#exactCandidate(
                    utterance
                ) ||
            utterance.lastExactCandidate;

        if (!candidate) {
            return false;
        }

        utterance.candidatePool = [
            candidate
        ];

        if (candidate.transcript) {
            utterance.transcript =
                candidate.transcript;
        }

        void SpeechMenu
            .#commitUtterance(
                utterance
            );

        return true;
    }

    static #candidateCommitTimeout(
        utterance
    ) {
        return utterance
            ?.candidatePool
            ?.some(
                candidate =>
                    candidate.continuation
            )
                ? SpeechMenu
                    .#commitSilenceTimeout
                : Math.min(
                    SpeechMenu
                        .#commitSilenceTimeout,
                    SpeechMenu
                        .#terminalCommitSilenceTimeout
                );
    }

    static #armCandidateHardDeadline(
        utterance
    ) {
        if (!utterance) {
            return false;
        }

        if (
            utterance
                .candidateHardCommitTimer !==
            undefined
        ) {
            clearTimeout(
                utterance
                    .candidateHardCommitTimer
            );
        }

        utterance.candidateHardCommitAt =
            performance.now() +
            SpeechMenu
                .#maximumCandidateHoldTimeout;

        utterance.candidateHardCommitTimer =
            setTimeout(
                () => {
                    utterance
                        .candidateHardCommitTimer =
                        undefined;

                    if (
                        SpeechMenu.#stopped ||
                        SpeechMenu.#utterance !==
                            utterance ||
                        utterance.committed ||
                        utterance.committing
                    ) {
                        return;
                    }

                    const currentExact =
                        SpeechMenu
                            .#exactCandidate(
                                utterance
                            );

                    if (currentExact) {
                        void SpeechMenu
                            .#commitUtterance(
                                utterance
                            );
                        return;
                    }

                    /*
                     * The recognizer advanced beyond the last exact
                     * transcript but is still inside a viable command.
                     * Do not commit the stale snapshot; ask Sherpa for
                     * its final decode of the newer partial instead.
                     */
                    if (
                        utterance
                            .lastExactCandidate &&
                        utterance
                            .lastExactCandidate
                            .revision !==
                            utterance
                                .transcriptRevision
                    ) {
                        SpeechMenu
                            .#finishUtterance(
                                "candidate-silence",
                                true
                            );
                    }
                },
                SpeechMenu
                    .#maximumCandidateHoldTimeout
            );

        return true;
    }

    static #scheduleCandidateCommit(
        utterance,
        revision
    ) {
        const exactCandidate =
            SpeechMenu
                .#exactCandidate(
                    utterance
                );

        if (
            !utterance ||
            utterance.committed ||
            utterance.committing ||
            !exactCandidate
        ) {
            return false;
        }

        if (
            SpeechMenu
                .#hasCompetingContinuation(
                    utterance,
                    exactCandidate
                )
        ) {
            return false;
        }

        utterance.lastExactCandidate = {
            ...exactCandidate,
            transcript:
                utterance.transcript,
            revision
        };

        if (
            !SpeechMenu.#isOpenEndedParameter(exactCandidate.commandElement)
        ) {
            SpeechMenu
                .#armCandidateHardDeadline(
                    utterance
                );
        }

        if (
            utterance
                .candidateCommitTimer !==
            undefined
        ) {
            clearTimeout(
                utterance
                    .candidateCommitTimer
            );

            utterance.candidateCommitTimer =
                undefined;
        }

        if (
            exactCandidate.continuation
        ) {
            return true;
        }

        /*
         * Once a terminal phrase is exact and no competing phrase can
         * still grow from the same transcript, the recognition decision
         * is complete.  Commit it immediately instead of holding the
         * utterance for the terminal silence timeout.  #commitUtterance()
         * stops the current Sherpa stream before running the action, so
         * the very next voiced frame can start a fresh utterance and
         * barge in even while the previous action is still finishing.
         *
         * Open/ambiguous phrases keep the normal hold above, preserving
         * cases such as "ready" -> "ready at four fifteen". Speech rate
         * changes that continuation dispatch hold, not pause detection.
         */
        void SpeechMenu
            .#commitUtterance(
                utterance
            );

        return true;
    }

    static #phraseCanContinue(
        transcript,
        phrase
    ) {
        const spoken =
            SpeechMenu
                .#normalizeTranscript(
                    transcript
                )
                .split(" ")
                .filter(Boolean);

        const template =
            String(
                phrase ||
                ""
            )
                .toLocaleLowerCase()
                .trim()
                .replace(
                    /\s+/g,
                    " "
                )
                .split(" ")
                .filter(Boolean);

        if (
            !spoken.length ||
            !template.length
        ) {
            return false;
        }

        const placeholder =
            token =>
                /^<[A-Za-z_$][\w$]*>$/
                    .test(token);

        const visit =
            (
                templateIndex,
                spokenIndex
            ) => {
                if (
                    spokenIndex >=
                    spoken.length
                ) {
                    return (
                        templateIndex <
                        template.length
                    );
                }

                if (
                    templateIndex >=
                    template.length
                ) {
                    return false;
                }

                const token =
                    template[
                        templateIndex
                    ];

                if (
                    !placeholder(token)
                ) {
                    const spokenToken =
                        spoken[
                            spokenIndex
                        ];

                    if (
                        token !==
                        spokenToken
                    ) {
                        /*
                         * Streaming recognizers revise the final word
                         * character-by-character/phoneme-by-phoneme.
                         * Keep a phrase alive when the last observed
                         * token is still a prefix of the expected token
                         * (for example "re" / "read" -> "ready").
                         */
                        if (
                            spokenIndex ===
                                spoken.length -
                                    1 &&
                            token.startsWith(
                                spokenToken
                            )
                        ) {
                            return true;
                        }

                        return false;
                    }

                    return visit(
                        templateIndex + 1,
                        spokenIndex + 1
                    );
                }

                for (
                    let next =
                        spokenIndex + 1;
                    next <=
                        spoken.length;
                    next++
                ) {
                    if (
                        next ===
                        spoken.length
                    ) {
                        return true;
                    }

                    if (
                        visit(
                            templateIndex + 1,
                            next
                        )
                    ) {
                        return true;
                    }
                }

                return false;
            };

        return visit(
            0,
            0
        );
    }

    static #hasExactLiteralPhrase(
        phrases,
        transcript
    ) {
        const spoken =
            SpeechMenu
                .#normalizeTranscript(
                    transcript
                );

        if (!spoken) {
            return false;
        }

        return (
            phrases || []
        )
            .some(
                phrase => {
                    const value =
                        String(
                            phrase ||
                            ""
                        )
                            .trim();

                    if (
                        !value ||
                        /<[A-Za-z_$][\w$]*>/
                            .test(value)
                    ) {
                        return false;
                    }

                    return (
                        SpeechMenu
                            .#normalizeTranscript(
                                value
                            ) ===
                        spoken
                    );
                }
            );
    }

    static #elementContinuationDepth(
        element,
        transcript
    ) {
        const group =
            SpeechMenu.#phraseGroups
                .find(
                    item =>
                        item.element ===
                        element
                );

        if (!group) {
            return undefined;
        }

        if (
            !SpeechMenu.#isOpenEndedParameter(element) &&
            SpeechMenu
                .#hasExactLiteralPhrase(
                    group.phrases,
                    transcript
                )
        ) {
            return undefined;
        }

        let depth;

        for (
            const phrase of
            group.phrases
        ) {
            if (
                !SpeechMenu
                    .#phraseCanContinue(
                        transcript,
                        phrase
                    )
            ) {
                continue;
            }

            const words =
                String(phrase)
                    .trim()
                    .split(/\s+/)
                    .filter(Boolean)
                    .length;

            depth =
                depth === undefined
                    ? words
                    : Math.min(
                        depth,
                        words
                    );
        }

        return depth;
    }

    static #elementDirectContinuationDepth(
        element,
        transcript
    ) {
        if (SpeechMenu.#typedContinuationViable(element, transcript, true) === false ||
            SpeechMenu.#typedContinuationViable(element, transcript) === false) return undefined;
        const pattern =
            element?.getAttribute?.(
                "speech-pattern"
            );

        if (!pattern) {
            return undefined;
        }

        const phrases =
            SpeechMenu
                .#expandRegexSource(
                    pattern
                );

        let depth;

        for (const phrase of phrases) {
            if (
                !SpeechMenu
                    .#phraseCanContinue(
                        transcript,
                        phrase
                    )
            ) {
                continue;
            }

            const words =
                String(phrase)
                    .trim()
                    .split(/\s+/)
                    .filter(Boolean)
                    .length;

            depth =
                depth === undefined
                    ? words
                    : Math.min(
                        depth,
                        words
                    );
        }

        return depth;
    }

    static #chainTransition(element) {
        const provider = element?.getAttribute("speech-chain-transition");
        if (provider) {
            const resolved = SpeechMenu.#resolve(provider);
            if (!resolved) return undefined;
            try {
                const value = resolved.fn.call(resolved.owner, element);
                if (!value || typeof value !== "object" || Array.isArray(value) || typeof value.then === "function" ||
                    (value.context != null && typeof value.context !== "string") ||
                    (value.surface != null && typeof value.surface !== "string")) return undefined;
                return {context: String(value.context || "").trim() || undefined,
                    surface: String(value.surface || "").trim() || undefined};
            } catch {return undefined;}
        }
        return {context: String(element?.getAttribute("speech-chain-next") || "").trim() || undefined,
            surface: element?.getAttribute("speech-chain-surface") || undefined};
    }

    static #chainContextTokens(
        element
    ) {
        return String(
            element
                ?.getAttribute?.(
                    "speech-chain-context"
                ) ||
            ""
        )
            .split(/[\s,]+/)
            .map(
                value =>
                    value.trim()
            )
            .filter(Boolean);
    }

    static #chainContextCandidates(
        context
    ) {
        const key =
            String(
                context ||
                ""
            ).trim();

        if (!key) {
            return [];
        }

        return SpeechMenu
            .#sortCandidates(
                [
                    ...SpeechMenu.#index().elements()
                ]
                    .filter(
                        element =>
                            SpeechMenu
                                .#chainContextTokens(
                                    element
                                )
                                .includes(
                                    key
                                ) && SpeechMenu.#candidateStateAvailable(element, true)
                    )
            );
    }

    static async #probeChainElement(
        element,
        transcript,
        utterance,
        signal
    ) {
        if (signal?.aborted) {
            return undefined;
        }

        return SpeechMenu
            .#processElement(
                element,
                transcript,
                utterance.id,
                SpeechMenu
                    .#candidateMenu(
                        element
                    ),
                false,
                signal,
                undefined,
                false,
                true
            );
    }

    static #isOpenEndedParameter(element) {
        return Boolean(element?.hasAttribute?.("speech-open-ended") || element?.hasAttribute?.("speech-collect"));
    }

    // Only these declared parser contexts participate in adjacent-value
    // ambiguity resolution. Other free-form collectors keep their own rules.
    static #speechValueKind(element) {
        const kind = String(element?.getAttribute?.("speech-preproc-context") || "").trim().toLocaleLowerCase();
        if (kind === "clock" || kind === "clock-parts") return "time";
        if (kind === "duration") return "duration";
        return undefined;
    }

    static #hasAdjacentTimeValueAmbiguity(first, second) {
        const firstKind = SpeechMenu.#speechValueKind(first);
        const secondKind = SpeechMenu.#speechValueKind(second);
        return Boolean(firstKind && secondKind);
    }

    // Normalize a declared time/duration capture independently of command
    // planning. This lets the planner test the first context's interpretation
    // even when a competing tail parse has already split the raw words.
    static #normalizeDeclaredSpeechValue(element, transcript) {
        const kind = SpeechMenu.#speechValueKind(element);
        const field = element?.getAttribute?.("speech-preproc-field");
        const pattern = element?.speechPattern;
        if (!kind || !field || !pattern) return undefined;
        pattern.lastIndex = 0;
        const match = pattern.exec(transcript);
        const value = match?.groups?.[field];
        if (!value) return undefined;
        const normalize = globalThis.SpeechLanguageController?.normalize;
        if (typeof normalize !== "function") return undefined;
        const canonical = normalize(value, kind === "time" ? "clock" : kind);
        if (typeof canonical !== "string" || !canonical) return undefined;
        return transcript.replace(value, canonical);
    }

    // Collect an opaque sequence using the item's own matching/preprocessing
    // contract. No language, numeric format, or value type is assumed.
    static async #collectSpeechSequence(element, words, utterance, signal, probe) {
        if (!element.hasAttribute("speech-collect")) return undefined;
        let accepted;
        for (let end = 1; end <= words.length; end++) {
            if (signal?.aborted) return undefined;
            const segment = words.slice(0, end).join(" ");
            const result = await probe(segment);
            if (result) accepted = {end, segment, result};
        }
        const collector=new globalThis.SpeechValueCollector({id:element,
            classify:()=>accepted ? {status:'valid',value:accepted.result.transcript,
                acceptedTranscript:accepted.segment,end:accepted.end} : {status:'incomplete'}});
        collector.update([{id:'probe',text:words.join(' '),final:false}]);
        const decision=collector.evaluate({boundary:Boolean(utterance.digestIsFinal)});
        const state={...decision,status:accepted?'valid':'pending'};
        // Probes include competing tail splits of this same collector. Publish
        // collector state only after the winning plan has been selected.
        return {state, accepted};
    }

    static #voskContext = async (id, transcript) => {
        const utterance = SpeechMenu.#utterance?.id === id ? SpeechMenu.#utterance : SpeechMenu.#finishedUtterances.get(id);
        // Grammar projection must not wait for command completion: that command
        // may itself be awaiting this decoder's final result.
        if (!utterance || utterance.chainCanceled || utterance.digestFailed) return {records: []};
        const available = SpeechMenu.#availableCandidates();
        utterance.voskInitialCandidates ??= available;
        utterance.voskInitialFrames ??= SpeechMenu.#surfaceFrames();
        // The command queue owns the continuation across its declared state
        // transitions. A consumed opener may now be unavailable in the UI;
        // neither the decoder nor the planner should attempt that opener again.
        const continuing = Boolean(utterance.digestTranscript);
        const context = continuing ? utterance.digestContext : undefined;
        const frames = continuing ? utterance.digestSurfaceStack : utterance.voskInitialFrames;
        let candidates = continuing ? SpeechMenu.#digestCandidates(context, frames) : utterance.voskInitialCandidates;
        candidates = candidates.filter(SpeechMenu.#commandAllowedWhileSleeping);
        const fullTranscript = transcript;
        let parallelPrefix = "";
        if (transcript && continuing) {
            const remaining = SpeechMenu.#digestRemainder(utterance, transcript);
            if (remaining === undefined) return {records: []};
            transcript = remaining;
        }
        if (transcript) {
            // Use the real planner's projected surfaces/context, with isolated
            // collector state and no execution or persistent utterance changes.
            const probe = {...utterance, digestClosed: true, digestIsFinal: false,
                chainActive: false, digestContext: context,
                digestSurfaceStack: frames,
                valueCollectors: new Map()};
            const plan = await SpeechMenu.#planDigest(candidates,
                SpeechMenu.#normalizeTranscript(transcript).split(" ").filter(Boolean), probe);
            if (!plan || plan.invalid) return {records: []};
            const last = plan.steps?.at(-1);
            if (last) {
                candidates = SpeechMenu.#digestCandidates(last.nextContext, last.nextSurfaceStack);
                const allWords = SpeechMenu.#normalizeTranscript(fullTranscript).split(" ").filter(Boolean);
                const remainingWords = SpeechMenu.#normalizeTranscript(transcript).split(" ").filter(Boolean);
                parallelPrefix = allWords.slice(0, allWords.length - remainingWords.length + plan.consumedWords).join(" ");
            }
            else if (!plan.pending) return {records: []};
        }
        return {parallelPrefix,
            selectHypothesis: (hypotheses, options) => SpeechMenu.#selectVoskHypothesis(id, hypotheses, options),
            records: candidates.map(element => {
            const kind = SpeechMenu.#speechValueKind(element) || element.getAttribute("speech-preproc-context");
            return {id: element.id || element.getAttribute("data-speech-editor-id"),
                pattern: element.getAttribute("speech-pattern"),
                atomic: element.getAttribute("speech-atomic-input"),
                nextContext:element.getAttribute("speech-chain-next"),
                digitCounts:element.getAttribute('speech-digit-counts')?.split(/[,\s]+/).filter(Boolean).map(Number),
                digitContext:element.getAttribute('speech-execution-context'),
                digitField:element.getAttribute('speech-digit-field'),
                digitVocabulary:globalThis.WMOFLanguagePack?.language?.speech?.digits,
                slotContext:element.getAttribute("speech-slot-context"),
                executionContext:element.getAttribute("speech-execution-context") || element.getAttribute("speech-preproc-context"),
                action: element.getAttribute("speech-function"),
                capture: element.getAttribute("speech-preproc-field"),
                expect: kind === "clock" ? "time" : kind === "percent" ? "number" : ["duration", "number", "digits", "date", "time"].includes(kind) ? kind : undefined};
        }).filter(record => record.pattern)};
    };

    static async #startWebSpeech(generation) {
        if(typeof globalThis.WebSpeechRecognizer!=="function")throw Error("The browser speech adapter is not loaded.");
        const recognizer=new globalThis.WebSpeechRecognizer({language:SpeechMenu.#language,
            ...globalThis.WMOF_WEB_SPEECH_CONFIG,selectHypothesis:SpeechMenu.#selectWebSpeechHypothesis,
            getCollectionSession:id=>{
                const owner=SpeechMenu.#utterance?.id===id?SpeechMenu.#utterance:SpeechMenu.#finishedUtterances.get(id);
                return owner&&SpeechMenu.#continuationSession(owner);
            },
            collectionSilenceMilliseconds:()=>SpeechMenu.#continuationPauseBoundaryMilliseconds()+SpeechMenu.#continuationDispatchDelayMilliseconds()});
        SpeechMenu.#recognizer=recognizer;SpeechMenu.#recognizerBackend="web-speech";
        recognizer.addEventListener("transcript",SpeechMenu.#onSherpaTranscript);
        recognizer.addEventListener("error",event=>{
            if(generation!==SpeechMenu.#sessionGeneration)return;
            SpeechMenu.#onSherpaError(event);
            if(event.detail?.fatal){
                SpeechMenu.#externalCapture=false;SpeechMenu.#modelReady=false;SpeechMenu.#stopped=true;
                void SpeechMenu.#releaseCapture();SpeechMenu.#emit("stopped",{deliberate:false});
            }
        });
        recognizer.addEventListener("status",SpeechMenu.#onSherpaStatus);
        recognizer.addEventListener("utteranceEnded",SpeechMenu.#onSherpaUtteranceEnded);
        recognizer.addEventListener("alternatives",event=>SpeechMenu.#emit("speechRecognitionAlternatives",event.detail));
        recognizer.addEventListener("resultTiming",event=>SpeechMenu.#emit("speechBrowserResultTiming",event.detail));
        recognizer.addEventListener("speechStart",()=>{
            if(SpeechMenu.#stopped || SpeechMenu.listeningSuspended){recognizer.ignoreUtterance();return;}
            const previous=SpeechMenu.#utterance || SpeechMenu.#commandBuffer?.pendingOwner;
            if(SpeechMenu.#utterance && recognizer.utteranceId===undefined){
                const closed=SpeechMenu.#utterance;
                if(closed.chainActive)SpeechMenu.#finishedUtterances.set(closed.id,closed);
                SpeechMenu.#finishUtterance("capture-segment-ended",false);
            }
            if(SpeechMenu.#utterance?.committed || SpeechMenu.#utterance?.recognitionStopped)SpeechMenu.#finishUtterance("committed",false);
            if(!SpeechMenu.#utterance){
                SpeechMenu.#beginUtterance(performance.now());
                if(previous && SpeechMenu.#commandBuffer?.hasPendingOwner(previous.id)){
                    const next=SpeechMenu.#utterance;
                    next.bufferPredecessor=previous;
                    next.bufferPredecessorChain=previous.bufferChain;
                    next.digestSurfaceStack=previous.digestSurfaceStack;
                    next.digestContext=previous.digestContext;
                    next.expectedSurfaces=new Set(previous.expectedSurfaces);
                }
            }else SpeechMenu.#cancelContinuationPause(SpeechMenu.#utterance);
        });
        recognizer.addEventListener("speechEnd",()=>{
            const utterance=SpeechMenu.#utterance;if(!utterance)return;
            utterance.continuationPauseStartedAt=performance.now();
            if(SpeechMenu.#hasOpenContinuation(utterance))SpeechMenu.#armContinuationPauseDeadline(utterance);
        });
        await recognizer.start();
        if(SpeechMenu.#stopped || generation!==SpeechMenu.#sessionGeneration){recognizer.close();return false;}
        SpeechMenu.#externalCapture=true;SpeechMenu.#modelReady=true;
        SpeechMenu.#emit("started",{language:SpeechMenu.#language,recognizer:"web-speech",pipeline:"browser",
            captureSettings:{capture:"browser-owned"},silenceTimeout:SpeechMenu.#silenceTimeout,
            commitSilenceTimeout:SpeechMenu.#commitSilenceTimeout,deliberate:true});
        return true;
    }

    static async #selectWebSpeechHypothesis(id, hypotheses, {isFinal=false,afterBarrier=false}={}) {
        const utterance=SpeechMenu.#utterance?.id===id?SpeechMenu.#utterance:SpeechMenu.#finishedUtterances.get(id);
        // Validate against the owned projected continuation. UI/action settlement
        // belongs to execution; awaiting it here blocks new native-session text.
        if(!utterance || utterance.chainCanceled || utterance.digestFailed)return;
        const continuing=Boolean(utterance.digestTranscript),context=continuing?utterance.digestContext:undefined;
        const buffered=Boolean(utterance.bufferPredecessor && SpeechMenu.#commandBuffer?.hasPendingOwner(utterance.bufferPredecessor.id));
        const frames=continuing||buffered?utterance.digestSurfaceStack:SpeechMenu.#surfaceFrames();
        const candidates=(continuing||buffered?SpeechMenu.#digestCandidates(context,frames):SpeechMenu.#availableCandidates())
            .filter(SpeechMenu.#commandAllowedWhileSleeping);
        let incompleteValue;
        // Sleeping does not search lower-ranked guesses for a way to wake.
        for(const hypothesis of SpeechMenu.#sleeping?hypotheses.slice(0,1):hypotheses){
            const normalized=SpeechMenu.#stripSynthesizedSpeech(SpeechMenu.#normalizeTranscript(hypothesis.text));
            const text=continuing?SpeechMenu.#digestRemainder(utterance,normalized):normalized;
            if(text===undefined || (!text&&!continuing))continue;
            const probe={...utterance,digestClosed:true,digestIsFinal:isFinal,chainActive:false,
                digestContext:context,digestSurfaceStack:frames,valueCollectors:new Map()};
            const plan=text?await SpeechMenu.#planDigest(candidates,text.split(" ").filter(Boolean),probe):{steps:[],exact:true};
            if(!plan || plan.invalid || (text&&!plan.steps?.length&&!plan.pending)){
                if(!SpeechMenu.#sleeping && candidates.some(element=>element.hasAttribute('speech-collect') &&
                    SpeechMenu.#classifySpeechValue(element,text,false)?.status==='incomplete'))
                    incompleteValue??={...hypothesis,text:normalized,collectingValue:true,valueStatus:'incomplete'};
                continue;
            }
            if(isFinal && !plan.exact)continue;
            // Alternatives may compete only as complete interpretations, not
            // by fishing a command out of words discarded as background junk.
            if(plan.steps?.some(step=>step.ignoredBefore))continue;
            if(utterance.chainCanceled||utterance.digestFailed)return;
            const last=plan.steps?.at(-1);
            const collectingValue=!SpeechMenu.#sleeping && Boolean(last?.commandElement.hasAttribute('speech-collect') &&
                last.canContinue && !plan.invalid && !plan.pending && !plan.remainder);
            return {...hypothesis,text:normalized,collectingValue,valueStatus:'valid'};
        }
        if(incompleteValue)return incompleteValue;
        // If a transition has no knowable projected surface (authentication is
        // one example), retry only the unvalidated tail after that boundary.
        // Already valid components and terminal final confirmations never wait.
        if(!afterBarrier && utterance.segmentBarrier){
            await utterance.segmentBarrier;
            return SpeechMenu.#selectWebSpeechHypothesis(id,hypotheses,{isFinal,afterBarrier:true});
        }
    }

    // Competing grammar searches are speculative. Only the existing planner
    // may decide whether their text fits the session's available continuation.
    // Probing uses isolated collectors and cannot execute UI/business actions.
    static async #selectVoskHypothesis(id, hypotheses, {isFinal = false} = {}) {
        const utterance = SpeechMenu.#utterance?.id === id ? SpeechMenu.#utterance : SpeechMenu.#finishedUtterances.get(id);
        if (utterance?.segmentBarrier) await utterance.segmentBarrier;
        if (!utterance || utterance.chainCanceled || utterance.digestFailed) return;
        const continuing = Boolean(utterance.digestTranscript);
        const context = continuing ? utterance.digestContext : undefined;
        const frames = continuing ? utterance.digestSurfaceStack : utterance.voskInitialFrames;
        const candidates = (continuing ? SpeechMenu.#digestCandidates(context, frames)
            : utterance.voskInitialCandidates || SpeechMenu.#availableCandidates())
            .filter(SpeechMenu.#commandAllowedWhileSleeping);
        let selected;
        for (const hypothesis of hypotheses) {
            if (!hypothesis.enabled || !hypothesis.precondition_met ||
                !Number.isFinite(hypothesis.total_cost) || hypothesis.start_frame !== 0) continue;
            const text = continuing ? SpeechMenu.#digestRemainder(utterance, hypothesis.text) : hypothesis.text;
            if (text === undefined) continue;
            const probe = {...utterance, digestClosed: true, digestIsFinal: isFinal,
                chainActive: false, digestContext: context, digestSurfaceStack: frames,
                valueCollectors: new Map()};
            if (text) {
                const plan = await SpeechMenu.#planDigest(candidates,
                    SpeechMenu.#normalizeTranscript(text).split(" ").filter(Boolean), probe);
                if (!plan || plan.invalid || (!plan.steps?.length && !plan.pending)) continue;
            } else if (!continuing) continue;
            // Scores can only compete over the same acoustic interval. Never
            // let a short branch win merely because it accumulated less cost.
            if (!selected || hypothesis.end_frame > selected.end_frame ||
                (hypothesis.end_frame === selected.end_frame && hypothesis.total_cost < selected.total_cost))
                selected = hypothesis;
        }
        if (utterance.chainCanceled || utterance.digestFailed) return;
        return selected;
    }

    static #commandStillAuthorized(element) {
        // Availability is checked before dispatch. A successful operation may
        // disable or hide its own trigger (End Trip is the clearest example).
        // Completion checks ownership/cancellation and authorization, not the
        // pre-operation UI state that the command was meant to change.
        if (!element?.isConnected) return false;
        const authorization = element.getAttribute("speech-authorized");
        if (!authorization) return true;
        const resolved = SpeechMenu.#resolve(authorization);
        try {return Boolean(resolved && resolved.fn.call(resolved.owner, element) === true);}
        catch {return false;}
    }

    static #digestCandidates(context, frames) {
        if (SpeechMenu.#sleeping) return SpeechMenu.#availableCandidates();
        const contextual = context ? SpeechMenu.#chainContextCandidates(context) : [];
        return [...new Set([...contextual, ...SpeechMenu.#availableCandidates(frames === undefined ? undefined : frames.at(-1)?.surface || null)])];
    }

    static #surfaceAcceptsCommand(element) {
        const accept = SpeechMenu.#surfaceHandlers.get(SpeechMenu.activeSurface)?.acceptCommand;
        if (!accept) return true;
        try {return accept(element) === true;} catch {return false;}
    }

    static #canAttemptStateCommand(element) {
        if (!SpeechMenu.#commandAllowedWhileSleeping(element)) return false;
        if (!element?.isConnected || !element.hasAttribute("data-speech-state-command") ||
            element.matches("[disabled], [hidden], [inert], [aria-hidden='true']")) return false;
        if (!SpeechMenu.#surfaceAcceptsCommand(element)) return false;
        const authorization = element.getAttribute("speech-authorized");
        if (authorization) {
            const resolved = SpeechMenu.#resolve(authorization);
            try {if (!resolved || resolved.fn.call(resolved.owner, element) !== true) return false;}
            catch {return false;}
        }
        return true;
    }
    static #stateAttemptCandidates(context, frames) {
        const available = SpeechMenu.#digestCandidates(context, frames);
        const surface = frames?.at(-1)?.surface;
        return [...new Set([...available, ...SpeechMenu.#index().elements().filter(element => {
            if (!SpeechMenu.#canAttemptStateCommand(element)) return false;
            const contexts = SpeechMenu.#chainContextTokens(element);
            if (contexts.length) return contexts.includes(context);
            const owner = element.closest('dialog, [popover], [speech-scope]');
            return !owner || owner === surface;
        })])];
    }

    // A bare parameter fragment is not a boundary for the preceding value.
    // Only a matching literal command prefix can release it before final decode.
    static #hasExplicitCommandPrefix(element, transcript) {
        const normalizedTranscript = SpeechMenu.#normalizeTranscript(transcript);
        const words = normalizedTranscript.split(" ").filter(Boolean);
        const pattern = element.getAttribute("speech-pattern") || "";
        const phrases = SpeechMenu.#expandRegexSource(pattern);
        // Do not use a broad regex match to classify an exact command:
        // optional literal prefixes can backtrack into a free-form parameter
        // (for example, "standard" can be captured as the duration itself).
        // The expanded phrase's literal prefix below distinguishes that case.
        return phrases.some(phrase => {
            // Keep capture markers intact: normalizing them as transcript text
            // turns <timeValue> into a literal command word, so a decoder's
            // unfinished "t" can incorrectly end the preceding clock value.
            const prefix = String(phrase)
                .replace(/<[^>]+>/g, token => ` ${token} `)
                .toLocaleLowerCase()
                .replace(/[^\p{L}\p{N}<>\s:]/gu, " ")
                .split(/\s+/).filter(Boolean);
            const parameter = prefix.findIndex(token => /^<[^>]+>$/.test(token));
            const literal = parameter < 0 ? prefix : prefix.slice(0, parameter);
            const literalPrefixMatches = literal.length > 0 && words.length <= literal.length &&
                words.every((word, index) =>
                    literal[index] === word || (index === words.length - 1 && literal[index]?.startsWith(word)));
            // An exact short alternative (such as "sync") must remain pending
            // when it is also the literal prefix of a parameterized alternative.
            return literalPrefixMatches && (parameter >= 0 ||
                SpeechMenu.#phraseCanContinue(transcript, phrase));
        });
    }

    static #hasLeadingValuePrefix(element, transcript) {
        const field = element.getAttribute("speech-preproc-field");
        const registration = SpeechMenu.#valueContexts.get(element.getAttribute("speech-preproc-context"));
        if (!field || !registration || !SpeechMenu.#isOpenEndedParameter(element)) return false;
        // Value-first commands still own a valid number before their literal
        // suffix arrives: "one twelve" -> "one twelve percent day goal".
        const marker = `<${field}>`;
        const valueFirst = SpeechMenu.#expandRegexSource(element.getAttribute("speech-pattern") || "")
            .some(phrase => phrase.trim().startsWith(marker) &&
                /[\p{L}\p{N}]/u.test(phrase.trim().slice(marker.length).replace(/<[^>]+>/g, "")));
        if (!valueFirst) return false;
        const collector = new globalThis.SpeechValueCollector({...registration.constraints, classify:registration.classify});
        collector.update([{id:"value-prefix",text:transcript,final:false}]);
        return ["valid","incomplete"].includes(collector.evaluate({boundary:false})?.status);
    }

    // True when the transcript begins with a command's literal introducer,
    // even when parameter words already follow it. Unlike #hasExplicitCommandPrefix,
    // this is for collector-boundary decisions, not partial-command detection.
    static #hasStartedCommandHead(element, transcript) {
        const first = SpeechMenu.#normalizeTranscript(transcript).split(" ")[0];
        return Boolean(first && SpeechMenu.#expandRegexSource(element.getAttribute("speech-pattern") || "")
            .some(phrase => SpeechMenu.#normalizeTranscript(phrase).split(" ")[0] === first));
    }

    static #hasExplicitCommandAnchor(element, transcript) {
        const words = SpeechMenu.#normalizeTranscript(transcript).split(" ").filter(Boolean);
        if (!words.length) return false;
        const phrases = SpeechMenu.#expandRegexSource(element.getAttribute("speech-pattern") || "");
        const expandedAnchor = phrases.some(phrase => {
            // Preserve generated parameter placeholders while normalizing
            // literal words; normalizeTranscript intentionally strips angle brackets.
            const prefix = String(phrase)
                .replace(/<[^>]+>/g, token => ` ${token} `)
                .toLocaleLowerCase()
                .replace(/[^\p{L}\p{N}<>\s:]/gu, " ")
                .split(/\s+/).filter(Boolean);
            const parameter = prefix.findIndex(token => /^<[^>]+>$/.test(token));
            const literal = parameter < 0 ? prefix : prefix.slice(0, parameter);
            if (parameter === 0 && prefix.slice(1).some(token => !/^<[^>]+>$/.test(token)) &&
                SpeechMenu.#classifySpeechValue(element, transcript)?.status === "valid" &&
                new RegExp(element.getAttribute("speech-pattern"), "i").test(transcript)) return true;
            return literal.length > 0 && words.length >= literal.length &&
                literal.every((word, index) => words[index] === word);
        });
        if (expandedAnchor) return true;

        // Regex expansion can fail closed for constructs it cannot safely
        // enumerate. Still recognize an unambiguous literal head directly
        // from the source pattern (e.g. "^ready at (?<spokenTime>.+)$").
        // Stop at the first regex operator so optional prefixes and parameter
        // syntax are never mistaken for required command words.
        const source = (element.getAttribute("speech-pattern") || "").replace(/^\^/, "");
        let literalSource = "";
        for (const char of source) {
            if ("\\\\()[]{}.*+?|^$".includes(char)) break;
            literalSource += char;
        }
        const literal = literalSource.toLocaleLowerCase()
            .replace(/[^\p{L}\p{N}\s:]/gu, " ")
            .split(/\s+/).filter(Boolean);
        return literal.length > 0 && words.length >= literal.length &&
            literal.every((word, index) => words[index] === word);
    }

    static #digestCanContinue(element, segment, candidates) {
        // A complete opener may still lead into a projected command context.
        // Only an explicit next command or a logical silence/final boundary
        // settles a chain head; native decoder endpoints do not.
        if (element.hasAttribute('speech-command-chain-head') &&
            new RegExp(element.getAttribute('speech-pattern'), 'i').test(segment)) return true;
        return (SpeechMenu.#typedContinuationViable(element, segment, true) !== false &&
            SpeechMenu.#elementDirectContinuationDepth(element, segment) !== undefined) ||
            candidates.some(other => other !== element &&
                SpeechMenu.#typedContinuationViable(other, segment, true) !== false &&
                SpeechMenu.#elementDirectContinuationDepth(other, segment) !== undefined);
    }

    static #typedContinuationViable(element, transcript, strictlyLonger = false) {
        // Atomic input has an explicit terminator in its declared pattern.
        // Its completeness must not depend on a recognizer's finite vocabulary.
        if (element.hasAttribute("speech-atomic-input")) {
            const match=new RegExp(element.getAttribute("speech-pattern"), "i").exec(transcript);
            if (match) {
                if (strictlyLonger && element.getAttribute("speech-atomic-input") === "credentials" && !match.groups?.confirmation) return true;
                return !strictlyLonger;
            }
            const mode=element.getAttribute("speech-atomic-input");
            const maximum=mode === "credentials" ? 8 : mode === "digits" ? 4 : undefined;
            if (maximum && globalThis.DigitSequence) {
                const digits=DigitSequence.parse(transcript, globalThis.WMOFLanguagePack?.language?.speech?.digits || {});
                return digits !== null && digits.length > 0 && digits.length <= maximum;
            }
        }
        const classification = SpeechMenu.#classifySpeechValue(element, transcript);
        if (classification?.status === "malformed") return false;
        if (classification && !strictlyLonger) return true;
        const kind = SpeechMenu.#speechValueKind(element);
        const compiler = globalThis.VoskPhraseListCompiler;
        const router = globalThis.VoskGrammarRouter;
        if (!compiler || !router || (!kind && !strictlyLonger)) return undefined;
        const pattern = element.getAttribute("speech-pattern");
        // An unbounded application collector may accept compound values beyond
        // the decoder's finite phrase list. That list cannot prove terminality.
        if (strictlyLonger && (element.hasAttribute("speech-open-ended") || /\.\+|\.\*/.test(pattern))) return undefined;
        if(globalThis.SpeechLanguageController)SpeechMenu.#speechVocabulary();
        let cached = SpeechMenu.#typedContinuationCache.get(element);
        if (!cached || cached.pattern !== pattern || cached.kind !== kind) {
            SpeechMenu.#speechVocabulary();
            const compiled = compiler.compileStages([{pattern, ...(kind ? {expect: kind} : {})}], {valuePhrases: SpeechMenu.#finiteSpeechValues});
            cached = {pattern, kind, paths: compiled.unsupported.length ? [] : compiled.paths.map(path =>
                ({...path, stages:path.stages.map(stage => ({...stage, tokenPhrases:stage.phrases.map(phrase => phrase.split(" "))}))}))};
            SpeechMenu.#typedContinuationCache.set(element, cached);
        }
        if (!cached.paths.length) return undefined;
        if (!strictlyLonger && SpeechMenu.#normalizeDeclaredSpeechValue(element, transcript)) return true;
        const words = SpeechMenu.#normalizeTranscript(transcript).split(" ").filter(Boolean);
        const viable = cached.paths.some(path => {
            const visit = (stage, offset) => {
                if (offset === words.length) return !strictlyLonger || stage < path.stages.length;
                if (stage === path.stages.length) return false;
                return path.stages[stage].tokenPhrases.some(tokens => {
                    const length = Math.min(tokens.length, words.length - offset);
                    for (let i = 0; i < length; i++) {
                        const word = words[offset + i];
                        if (word !== tokens[i] && !(offset + i === words.length - 1 && tokens[i].startsWith(word))) return false;
                    }
                    if (offset + length === words.length) return !strictlyLonger || length < tokens.length ||
                        words.at(-1) !== tokens[length - 1] || stage + 1 < path.stages.length;
                    return visit(stage + 1, offset + tokens.length);
                });
            };
            return visit(0, 0);
        });
        if (viable || kind !== "duration") return viable;
        // Compound durations can grow past one quantity/unit pair. Unknown
        // vocabulary proves malformation; known vocabulary alone does not.
        const field = element.getAttribute("speech-preproc-field");
        const match = element.speechPattern?.exec(transcript);
        const value = match?.groups?.[field];
        if (!value) return viable;
        cached.durationWords ??= new Set([...SpeechMenu.#finiteSpeechValues.duration.flatMap(phrase => phrase.split(" ")), "and"]);
        const valueWords = SpeechMenu.#normalizeTranscript(value).split(" ").filter(Boolean);
        return valueWords.every((word, index) => cached.durationWords.has(word) ||
            (index === valueWords.length - 1 && [...cached.durationWords].some(token => token.startsWith(word))));
    }

    static async #planDigest(candidates, words, utterance, signal, depth = 0, memo = new Map(), projectedContext = utterance.digestContext, projectedFrames = utterance.digestSurfaceStack, optimistic = false) {
        if (signal?.aborted || !words.length) return undefined;
        memo.elementIds ??= new Map(SpeechMenu.#index().elements()
            .map((element, index) => [element, index]));
        memo.contexts ??= new Map();
        memo.probes ??= new Map();
        memo.surfaces ??= new Map();
        if (projectedFrames) for (const frame of projectedFrames) {
            if (!memo.surfaces.has(frame.surface)) memo.surfaces.set(frame.surface, memo.surfaces.size);
        }
        const scopeKey = projectedFrames?.map(frame => memo.surfaces.get(frame.surface) + ':' + (frame.context || '')).join('/') ?? 'actual';
        const key = scopeKey + ":" + String(projectedContext || "") + ":" +
            candidates.map(element => memo.elementIds.get(element)).join(",") + ":" + words.join(" ");
        if (memo.has(key)) return memo.get(key);
        let best;
        // A longer command owns its words before shorter commands can split them.
        const select = plan => {
            if (!plan) return;
            if (globalThis.SpeechCommandBranchPolicy.compare(plan, best, {final: utterance.digestIsFinal}) > 0) best = plan;
        };
        for (const element of candidates) {
            if (signal?.aborted) return undefined;
            const full = words.join(" ");
            const classification = SpeechMenu.#classifySpeechValue(element, full, utterance.digestIsFinal);
            const malformedContext = classification?.status === "malformed" ? classification : undefined;
            if (malformedContext) select({steps: [], exact: false, invalid: true,
                malformedContext, consumedWords: 0, remainder: full});
            const partialDepth = SpeechMenu.#elementDirectContinuationDepth(element, full);
            // An owned child context has first refusal over bare values. A
            // global value-first goal must not rescue a malformed Ready value.
            if (!projectedContext && !utterance.digestIsFinal && SpeechMenu.#hasLeadingValuePrefix(element, full)) {
                select({steps:[], exact:false, continuation:true, terminal:false,
                    pending:{element,transcript:full,hasCommandPrefix:false,headStarted:false},
                    consumedWords:0,remainder:full,depth:0});
            }
            if (partialDepth !== undefined && SpeechMenu.#typedContinuationViable(element, full) !== false) select({steps: [], exact: false, continuation: true,
                terminal: false, pending: {element, transcript: full,
                    hasCommandPrefix: SpeechMenu.#hasExplicitCommandPrefix(element, full),
                    headStarted: SpeechMenu.#hasStartedCommandHead(element, full)}, consumedWords: 0,
                remainder: full, depth: partialDepth});
            else if (SpeechMenu.#typedContinuationViable(element, full) !== false &&
                SpeechMenu.#hasExplicitCommandPrefix(element, full)) {
                // Some patterns have a literal prefix followed by an optional
                // word and a parameter; direct-continuation analysis can miss
                // that prefix. Keep it pending instead of executing a shorter
                // exact command that happens to match the same first word.
                select({steps: [], exact: false, continuation: true, terminal: false,
                    pending: {element, transcript: full, hasCommandPrefix: true,
                        headStarted: SpeechMenu.#hasStartedCommandHead(element, full)},
                    consumedWords: 0, remainder: full, depth: 0});
            }
            if (!memo.probes.has(element)) memo.probes.set(element, new Map());
            const probes = memo.probes.get(element);
            const probeSegment = segment => {
                if (!probes.has(segment)) probes.set(segment,
                    SpeechMenu.#probeChainElement(element, segment, utterance, signal));
                return probes.get(segment);
            };
            const collector = await SpeechMenu.#collectSpeechSequence(element, words, utterance, signal, probeSegment);
            for (let end = 1; end <= words.length; end++) {
                if (collector && end !== collector.accepted?.end) continue;
                const segment = words.slice(0, end).join(" ");
                const probe = await probeSegment(segment);
                if (!probe || signal?.aborted) continue;
                const projection = SpeechMenu.#chainTransition(element);
                if (!projection) continue;
                const declaredContext = projection.context;
                const transition = projection.surface;
                let frames = projectedFrames?.map(frame => ({...frame}));
                if (transition || declaredContext) {
                    frames ??= SpeechMenu.#surfaceFrames();
                    if (transition === 'pop' || transition === 'close') frames.pop();
                    else if (transition) {
                        let surface;
                        try {surface = document.querySelector(transition);} catch {}
                        if (surface && frames.at(-1)?.surface !== surface) frames.push({surface, context: declaredContext});
                    }
                    if (declaredContext) {
                        const surface = SpeechMenu.#chainContextCandidates(declaredContext)[0]?.closest('dialog, [popover], [speech-scope]');
                        if (surface && frames.at(-1)?.surface !== surface) frames.push({surface, context: declaredContext});
                        else if (frames.length) frames.at(-1).context = declaredContext;
                    }
                }
                const context = frames === undefined ? declaredContext : frames.at(-1)?.context;
                const nextSurface = frames?.at(-1)?.surface;
                if (nextSurface && !memo.surfaces.has(nextSurface)) memo.surfaces.set(nextSurface, memo.surfaces.size);
                const contextKey = String(context || '') + ':' + (nextSurface ? memo.surfaces.get(nextSurface) : frames ? 'page' : 'actual');
                if (!memo.contexts.has(contextKey)) memo.contexts.set(contextKey, optimistic ? SpeechMenu.#stateAttemptCandidates(context, frames) : SpeechMenu.#digestCandidates(context, frames));
                const next = memo.contexts.get(contextKey);
                const step = {...probe, segmentTranscript: segment, optimistic, collector: collector?.state,
                    nextContext: context, nextSurfaceStack: frames, context: projectedContext,
                    surfaceStack: projectedFrames,
                    surface: projectedFrames?.at(-1)?.surface,
                    canContinue: (SpeechMenu.#typedContinuationViable(element, segment, true) ?? SpeechMenu.#isOpenEndedParameter(element)) ||
                        SpeechMenu.#digestCanContinue(element, segment, candidates)};
                const remaining = words.slice(end);
                step.decision = {status: remaining.length ? "defer" : step.canContinue ? "incomplete" : "valid",
                    transcript: segment, remainder: remaining.join(" ")};
                if (remaining.length && element.hasAttribute("speech-dispatch-boundary")) {
                    select({steps:[step], exact:true, continuation:false, terminal:true,
                        dispatchBoundary:true, consumedWords:end, remainder:remaining.join(" ")});
                    continue;
                }
                if (remaining.length) {
                    let tail = await SpeechMenu.#planDigest(next, remaining, utterance, signal, depth + 1, memo, context, frames, optimistic);
                    let skippedTailWords = 0;
                    // A non-collector command may be followed by recognition
                    // junk before the next valid command. If direct continuation
                    // fails, search later tail offsets rather than invalidating
                    // the already-valid command at the head.
                    const collectorStep = SpeechMenu.#isOpenEndedParameter(element);
                    if ((!tail || tail.invalid) && !collectorStep) {
                        for (let skip = 1; skip < remaining.length; skip++) {
                            const later = await SpeechMenu.#planDigest(
                                next, remaining.slice(skip), utterance, signal, depth + 1, memo,
                                context, frames, optimistic);
                            if (signal?.aborted) return undefined;
                            const root = later?.steps[0];
                            if (SpeechMenu.#rejectsRecoveredPrefix(root?.commandElement,
                                [remaining.slice(0, skip).join(" "), root?.ignoredBefore].filter(Boolean).join(" "))) continue;
                            if (later && !later.invalid && root &&
                                SpeechMenu.#hasExplicitCommandAnchor(root.commandElement, root.segmentTranscript)) {
                                tail = {...later, steps: [{...root,
                                    ignoredBefore: [remaining.slice(0, skip).join(" "), root.ignoredBefore].filter(Boolean).join(" ")}, ...later.steps.slice(1)]};
                                skippedTailWords = skip;
                                break;
                            }
                        }
                    }
                    const tailRoot = tail?.steps[0]?.commandElement || tail?.pending?.element;
                    const tailTranscript = tail?.steps[0]?.segmentTranscript || tail?.pending?.transcript || "";
                    const explicitTailBoundary = tailRoot &&
                        (SpeechMenu.#hasExplicitCommandAnchor(tailRoot, tailTranscript) ||
                            (utterance.digestIsFinal && tail.exact && !tail.pending &&
                                SpeechMenu.#hasAdjacentTimeValueAmbiguity(element, tailRoot)));

                    // When adjacent time/duration values overlap, give the
                    // earlier value first refusal over the ambiguous words.
                    // This is parser-driven: absorb the tail only if the
                    // complete combined phrase is valid in the first value's
                    // declared context. Literal command anchors that cannot
                    // parse as part of the first value remain real boundaries.
                    if (tail && !tail.invalid && tailRoot &&
                        SpeechMenu.#hasAdjacentTimeValueAmbiguity(element, tailRoot)) {
                        const tailWords = tailTranscript.split(" ").filter(Boolean);
                        const mergedEnd = end + skippedTailWords + tail.consumedWords;
                        if (tailWords.length && mergedEnd > end) {
                            const mergedSegment = words.slice(0, mergedEnd).join(" ");
                            const normalizedMerged = SpeechMenu.#normalizeDeclaredSpeechValue(element, mergedSegment);
                            const mergedProbe = normalizedMerged
                                ? await probeSegment(normalizedMerged)
                                : await probeSegment(mergedSegment);
                            if (mergedProbe && !signal?.aborted) {
                                const mergedStep = {...mergedProbe, segmentTranscript: mergedSegment, optimistic,
                                    nextContext: context, nextSurfaceStack: frames, context: projectedContext,
                                    surfaceStack: projectedFrames, surface: projectedFrames?.at(-1)?.surface,
                                    canContinue: (SpeechMenu.#typedContinuationViable(element, mergedSegment, true) ?? SpeechMenu.#isOpenEndedParameter(element)) ||
                                        SpeechMenu.#digestCanContinue(element, mergedSegment, candidates)};
                                select({steps: [mergedStep], exact: true,
                                    continuation: mergedStep.canContinue, terminal: !mergedStep.canContinue,
                                    consumedWords: mergedEnd, remainder: words.slice(mergedEnd).join(" ")});
                                continue;
                            }
                        }
                    }

                    const skippedBoundary = tail?.steps[0]?.ignoredBefore;
                    const skippedCommand = skippedBoundary && next.some(candidate =>
                        SpeechMenu.#hasExplicitCommandAnchor(candidate, skippedBoundary));
                    if (collectorStep && tail && !tail.invalid && explicitTailBoundary && !skippedBoundary) {
                        const deferred = SpeechMenu.#classifySpeechValue(element, full, utterance.digestIsFinal,
                            {transcript: segment, remainder: remaining.join(" ")});
                        if (deferred?.status === "defer") step.collector = {...step.collector,
                            status: "defer", value: deferred.value, acceptedTranscript: segment,
                            remainder: deferred.remainder};
                    }
                    if (collectorStep && (!tail || tail.invalid || !explicitTailBoundary || (skippedBoundary && !skippedCommand))) {
                        // Never split a growing free-form value at a bare
                        // parameter match. A real command literal can end it.
                        select({steps: [step], exact: false, continuation: false, terminal: false,
                            invalid: true, malformedContext: tail?.malformedContext || malformedContext,
                            consumedWords: end, remainder: remaining.join(" ")});
                    } else if (tail) select({...tail, steps: [step, ...tail.steps],
                        consumedWords: end + skippedTailWords + tail.consumedWords});
                    else select({steps: [step], exact: false, continuation: false, terminal: false,
                        invalid: true, malformedContext, consumedWords: end, remainder: remaining.join(" ")});
                } else {
                    const future = context ? SpeechMenu.#chainContextCandidates(context) : [];
                    // A valid time/duration prefix is not necessarily a complete
                    // value ("four twenty" can still become "four twenty two").
                    // Hold these typed collectors until the utterance boundary
                    // so later words are adjudicated in the original context.
                    const awaitingTypedValueBoundary = !utterance.digestIsFinal &&
                        element.hasAttribute("speech-collect") && Boolean(SpeechMenu.#speechValueKind(element)) &&
                        SpeechMenu.#typedContinuationViable(element, segment, true) !== false;
                    select({steps: [step], exact: !awaitingTypedValueBoundary,
                        continuation: awaitingTypedValueBoundary || future.length > 0 || step.canContinue,
                        terminal: !awaitingTypedValueBoundary && future.length === 0 && !step.canContinue,
                        consumedWords: end, remainder: ""});
                }
            }
        }
        // A malformed collector does not earn its projected state transition.
        // Recover only at a literal command boundary in the original context.
        if ((!best || best.invalid || (utterance.digestIsFinal && best.pending)) &&
            !(projectedContext && best?.malformedContext)) {
            for (let skip = 1; skip < words.length; skip++) {
                if (!candidates.some(element => SpeechMenu.#hasExplicitCommandAnchor(element, words.slice(skip).join(" ")))) continue;
                const later = await SpeechMenu.#planDigest(candidates, words.slice(skip), utterance, signal,
                    depth + 1, memo, projectedContext, projectedFrames, optimistic);
                if (signal?.aborted) return undefined;
                const root = later?.steps[0];
                if (!later || later.invalid || !root || !SpeechMenu.#hasExplicitCommandAnchor(root.commandElement, root.segmentTranscript)) continue;
                if (SpeechMenu.#rejectsRecoveredPrefix(root.commandElement,
                    [words.slice(0, skip).join(" "), root.ignoredBefore].filter(Boolean).join(" "))) continue;
                best = {...later, steps: [{...root,
                    ignoredBefore: [words.slice(0, skip).join(" "), root.ignoredBefore].filter(Boolean).join(" ")}, ...later.steps.slice(1)],
                    consumedWords: skip + later.consumedWords};
                break;
            }
        }
        memo.set(key, best);
        return best;
    }

    static #rejectsRecoveredPrefix(element, prefix) {
        const normalized = SpeechMenu.#normalizeTranscript(prefix);
        return (element?.getAttribute("speech-reject-prefix") || "").split("|").filter(Boolean)
            .some(value => normalized === value || normalized.endsWith(" " + value));
    }

    static async #planCommandChain(utterance, transcript, signal) {
        utterance.valueCollectors?.clear();
        const normalized = SpeechMenu.#normalizeTranscript(transcript);
        const words = normalized.split(" ").filter(Boolean);
        if (!words.length) return undefined;
        let best;
        let offset = 0;
        let headViable = false;
        // Search beyond a free-form collector at the head. During voice login,
        // for example, the spoken prompt can be transcribed as leading noise;
        // a collector must not absorb that noise and hide the following digits.
        // Keep the collector as a fallback if no more specific tail command fits.
        for (let attempt = 0; attempt < 2; attempt++) {
            SpeechMenu.#index().flush();
            const generation = SpeechMenu.#index().generation;
            best = undefined;
            offset = 0;
            headViable = false;
            let collectorFallback;
            let invalidFallback;
            let malformedHead = false;
            for (let start = 0; start < words.length; start++) {
                const candidate = await SpeechMenu.#planDigest(
                    SpeechMenu.#digestCandidates(utterance.digestContext, utterance.digestSurfaceStack),
                    words.slice(start), utterance, signal);
                if (signal?.aborted) return undefined;
                if (!candidate || (!candidate.steps.length && !candidate.pending)) continue;
                // A bare pending parameter at a later offset is not a command
                // boundary; it must not preempt a collector that validly owns
                // the complete value at the head of the transcript.
                if (start > 0 && !candidate.steps.length && candidate.pending &&
                    !candidate.pending.hasCommandPrefix) continue;
                const firstStep = candidate.steps[0];
                if (start === 0 && candidate.malformedContext && firstStep &&
                    SpeechMenu.#hasExplicitCommandAnchor(firstStep.commandElement, firstStep.segmentTranscript))
                    malformedHead = true;
                if (start > 0 && malformedHead && (!firstStep ||
                    !SpeechMenu.#hasExplicitCommandAnchor(firstStep.commandElement, firstStep.segmentTranscript))) continue;
                if (SpeechMenu.#rejectsRecoveredPrefix(firstStep?.commandElement,
                    [words.slice(0, start).join(" "), firstStep?.ignoredBefore].filter(Boolean).join(" "))) continue;
                const collector = firstStep && (
                    firstStep.commandElement.hasAttribute("speech-collect") ||
                    firstStep.commandElement.hasAttribute("speech-open-ended"));
                if (start === 0 && !candidate.invalid &&
                    (!collector || SpeechMenu.#hasExplicitCommandAnchor(
                        firstStep.commandElement, firstStep.segmentTranscript))) headViable = true;
                // An explicitly introduced collector owns the head until a
                // following command establishes a real boundary. Do not let a
                // trailing fragment (for example, "two") steal part of its value.
                if (start === 0 && collector && candidate.steps.length === 1 &&
                    !candidate.pending && !candidate.invalid &&
                    SpeechMenu.#hasExplicitCommandAnchor(firstStep.commandElement, firstStep.segmentTranscript)) {
                    best = candidate;
                    offset = 0;
                    break;
                }
                // An unanchored collector is only a fallback when it stands
                // alone. Keep scanning every offset so a login collector does
                // not absorb announcement noise before the digits.
                if (collector && candidate.steps.length === 1 && !candidate.pending && !candidate.invalid) {
                    const score = candidate.consumedWords;
                    const priorScore = collectorFallback?.candidate.consumedWords ?? -1;
                    if (score > priorScore || (score === priorScore && start < collectorFallback.offset)) {
                        collectorFallback = {candidate, offset: start};
                    }
                    continue;
                }
                if (candidate.invalid) {
                    // If a command with a literal prefix owns the head and its
                    // collector cannot establish a real boundary, do not slide
                    // into the remainder and reinterpret part of that value as
                    // a standalone command. This is what keeps "ready at four
                    // twenty two" together instead of turning "two" into a
                    // separate duration. Unanchored collectors (e.g. login
                    // digits after announcement noise) still allow tail search.
                    const first = candidate.steps[0];
                    const firstIsCollector = first && SpeechMenu.#isOpenEndedParameter(first.commandElement);
                    if (start === 0 && firstIsCollector &&
                        SpeechMenu.#hasExplicitCommandAnchor(first.commandElement, first.segmentTranscript)) {
                        best = candidate;
                        offset = 0;
                        break;
                    }
                    // Keep invalid plans as a fallback, but continue looking
                    // for a valid command or collector at a later offset.
                    const score = candidate.consumedWords;
                    const priorScore = invalidFallback?.candidate.consumedWords ?? -1;
                    if (score > priorScore || (score === priorScore && start < invalidFallback.offset)) {
                        invalidFallback = {candidate, offset: start};
                    }
                    continue;
                }
                best = candidate;
                offset = start;
                break;
            }
            if (!best && collectorFallback) {
                best = collectorFallback.candidate;
                offset = collectorFallback.offset;
            }
            if (!best && invalidFallback) {
                best = invalidFallback.candidate;
                offset = invalidFallback.offset;
            }
            SpeechMenu.#index().flush();
            if (generation === SpeechMenu.#index().generation) break;
            best = undefined;
            offset = 0;
            utterance.valueCollectors?.clear();
        }
        // Invalid-state commands remain lower priority, but can also begin
        // after leading recognition noise.
        if ((!best || best.invalid) && SpeechMenu.#executionEnabled && globalThis.WMOFStateTransactions) {
            for (let start = 0; start < words.length; start++) {
                const attempted = await SpeechMenu.#planDigest(
                    SpeechMenu.#stateAttemptCandidates(utterance.digestContext, utterance.digestSurfaceStack),
                    words.slice(start), utterance, signal, 0, new Map(),
                    utterance.digestContext, utterance.digestSurfaceStack, true);
                if (signal?.aborted) return undefined;
                if (attempted?.exact && !SpeechMenu.#rejectsRecoveredPrefix(attempted.steps[0]?.commandElement,
                    [words.slice(0, start).join(" "), attempted.steps[0]?.ignoredBefore].filter(Boolean).join(" "))) { best = attempted; offset = start; break; }
            }
        }
        // A pending longer command must also win before any step has executed.
        // Otherwise fallback matching can dispatch its shorter exact form.
        if (!best) return undefined;
        // Recovery at the first segment locates the utterance head. Leading
        // junk is not part of an executed command and may be revised by ASR.
        const recoveredPrefix = !utterance.digestTranscript && best.steps[0]?.ignoredBefore;
        if (recoveredPrefix) {
            const ignoredWords = recoveredPrefix.split(" ").filter(Boolean).length;
            best = {...best, steps: [{...best.steps[0], ignoredBefore: ""}, ...best.steps.slice(1)],
                consumedWords: best.consumedWords - ignoredWords};
            offset += ignoredWords;
        }
        const root = best.steps[0] || best.pending || best.malformedContext;
        if (offset && root?.commandElement?.getAttribute("speech-atomic-input") === "digits") {
            const vocabulary = globalThis.WMOFLanguagePack?.language?.speech?.digits || {};
            if (globalThis.DigitSequence && globalThis.DigitSequence.parse(words[offset - 1], vocabulary) !== null) return undefined;
        }
        if (!utterance.digestClosed && !utterance.digestFailed && !signal?.aborted) {
            utterance.valueCollectors ??= new Map();
            for (const step of best.steps) {
                if (step.collector) utterance.valueCollectors.set(step.commandElement, step.collector);
            }
            if (best.pending?.element.hasAttribute("speech-collect") &&
                !utterance.valueCollectors.has(best.pending.element)) {
                utterance.valueCollectors.set(best.pending.element,
                    {status: "pending", transcript: best.pending.transcript});
            }
        }
        return {kind: "chain", utteranceId: utterance.id,
            decision: {status: best.invalid ? "malformed" : best.exact && !best.pending && !best.steps.at(-1)?.canContinue
                ? "valid" : best.steps.length ? "defer" : "incomplete",
                transcript: best.steps.map(step => step.segmentTranscript).join(" "),
                remainder: best.remainder || best.pending?.transcript || ""},
            commandElement: root?.commandElement || root?.element,
            speechMenuElement: root?.speechMenuElement,
            transcript: words.slice(offset).join(" "),
            ignoredPrefix: words.slice(0, offset).join(" "),
            dispatchBoundary: Boolean(best.dispatchBoundary),
            exact: Boolean(best.exact), continuation: Boolean(best.continuation),
            system: false, depth: best.depth ?? Number.MAX_SAFE_INTEGER, order: -1,
            chain: best.steps, pending: best.pending, headViable, terminal: Boolean(best.terminal),
            malformedContext: best.malformedContext,
            invalid: Boolean(best.invalid), remainder: best.remainder || ""};
    }

        static async #refreshCandidatePool(
        utterance,
        transcript,
        signal
    ) {
        SpeechMenu.extrapolatePhrases();

        const chain =
            await SpeechMenu
                .#planCommandChain(
                    utterance,
                    transcript,
                    signal
                );

        if (
            chain &&
            !signal?.aborted
        ) {
            return [
                chain
            ];
        }

        const previous =
            utterance.candidatePool ||
            [];

        const previousElements =
            new Set(
                previous
                    .map(
                        candidate =>
                            candidate
                                .commandElement
                    )
                    .filter(Boolean)
            );

        const all =
            SpeechMenu
                .#availableCandidates();

        const source =
            previousElements.size
                ? all.filter(
                    element =>
                        previousElements
                            .has(element)
                )
                : all;

        const evaluated =
            await Promise.all(
                source.map(
                    async (
                        element,
                        order
                    ) => {
                        if (signal?.aborted) {
                            return false;
                        }

                        const continuationDepth =
                            SpeechMenu
                                .#elementContinuationDepth(
                                    element,
                                    transcript
                                );

                        const speechMenuElement =
                            SpeechMenu
                                .#candidateMenu(
                                    element
                                );

                        const exact =
                            await SpeechMenu
                                .#processElement(
                                    element,
                                    transcript,
                                    utterance.id,
                                    speechMenuElement,
                                    false,
                                    signal
                                );

                        if (signal?.aborted) {
                            return false;
                        }

                        const openEnded = SpeechMenu.#isOpenEndedParameter(element);
                        if (!exact && SpeechMenu.#typedContinuationViable(element, transcript) === false) return false;

                        const previousOpenEndedExact =
                            openEnded &&
                            utterance
                                .lastExactCandidate
                                ?.commandElement ===
                                    element &&
                            String(
                                transcript ||
                                ""
                            )
                                .toLocaleLowerCase()
                                .startsWith(
                                    String(
                                        utterance
                                            .lastExactCandidate
                                            ?.transcript ||
                                        ""
                                    )
                                        .toLocaleLowerCase()
                                        .trim() +
                                    " "
                                );

                        const continuation =
                            continuationDepth !==
                                undefined ||
                            (
                                openEnded &&
                                (
                                    Boolean(
                                        exact
                                    ) ||
                                    previousOpenEndedExact
                                )
                            );

                        if (
                            !exact &&
                            !continuation
                        ) {
                            return false;
                        }

                        return {
                            kind: "command",
                            utteranceId:
                                utterance.id,
                            commandElement:
                                element,
                            speechMenuElement,
                            transcript,
                            exact:
                                Boolean(exact),
                            continuation,
                            system:
                                SpeechMenu
                                    .#effectiveModal(
                                        element
                                    ) ===
                                    "system",
                            depth:
                                continuationDepth ??
                                (
                                    openEnded &&
                                    continuation
                                        ? 1
                                        : Number.MAX_SAFE_INTEGER
                                ),
                            order
                        };
                    }
                )
            );

        if (signal?.aborted) {
            return [];
        }

        let next =
            evaluated
                .filter(Boolean)
                .sort(
                    (left, right) => {
                        const leftSystemExact =
                            left.system &&
                            left.exact
                                ? 1
                                : 0;
                        const rightSystemExact =
                            right.system &&
                            right.exact
                                ? 1
                                : 0;

                        return (
                            rightSystemExact -
                                leftSystemExact ||
                            left.depth -
                                right.depth ||
                            left.order -
                                right.order
                        );
                    }
                );

        /*
         * The candidate pool behaves like a queue.  Newer words
         * make shorter/front candidates ineligible, so discard
         * those first before considering the longer continuations.
         */
        while (
            next.length > 1 &&
            !next[0].exact &&
            !next[0].continuation
        ) {
            next.shift();
        }

        /*
         * Recognition engines can revise earlier words.  If pruning
         * an existing queue leaves nothing, reseed from every
         * currently available speech candidate for the new revision.
         */
        if (
            !next.length &&
            previousElements.size &&
            !signal?.aborted
        ) {
            utterance.candidatePool = [];

            return SpeechMenu
                .#refreshCandidatePool(
                    utterance,
                    transcript,
                    signal
                );
        }

        return next;
    }

    static async #processTranscript(
        text,
        utteranceId,
        execute = true
    ) {
        SpeechMenu.extrapolatePhrases();

        for (
            const element of
            SpeechMenu.#availableCandidates()
        ) {
            const result =
                await SpeechMenu
                    .#processElement(
                        element,
                        text,
                        utteranceId,
                        SpeechMenu
                            .#candidateMenu(
                                element
                            ),
                        SpeechMenu
                            .#shouldExecuteElement(
                                element,
                                execute
                            )
                    );

            if (result) {
                return result;
            }
        }

        return false;
    }

    static #candidateMenu(element) {
        return (
            element.closest(
                "speech-menu"
            ) ||
            element.closest(
                "dialog, details, [popover]"
            ) ||
            undefined
        );
    }

    static #normalizeModal(value) {
        if (value === "system") {
            return "system";
        }

        if (value === "top-level") {
            return "top-level";
        }

        if (
            value === "default" ||
            value === ""
        ) {
            return "default";
        }

        return undefined;
    }

    static #shouldExecuteElement(
        element,
        requested =
            SpeechMenu.#executionEnabled
    ) {
        return Boolean(
            requested ||
            (
                SpeechMenu
                    .#systemExecutionPassthrough &&
                !['SpeechMenu.close', 'SpeechMenu.cancel'].includes(element.getAttribute('speech-function')) &&
                SpeechMenu
                    .#effectiveModal(
                        element
                    ) ===
                    "system"
            )
        );
    }

    static #effectiveModal(element) {
        if (['SpeechMenu.close', 'SpeechMenu.cancel'].includes(element.getAttribute('speech-function'))) return 'system';
        if (
            element.hasAttribute(
                "speech-modal"
            )
        ) {
            return SpeechMenu
                .#normalizeModal(
                    element.getAttribute(
                        "speech-modal"
                    )
                );
        }

        const menu =
            element.closest(
                "speech-menu"
            );

        if (
            menu?.hasAttribute(
                "speech-modal"
            )
        ) {
            return SpeechMenu
                .#normalizeModal(
                    menu.getAttribute(
                        "speech-modal"
                    )
                );
        }

        return undefined;
    }

    static #openPopover(element) {
        try {
            return element.matches(
                ":popover-open"
            );
        }
        catch {
            return false;
        }
    }

    static #speechIndex(
        element
    ) {
        if (!element) return 0;

        const value =
            Number(
                element.getAttribute(
                    "speech-index"
                )
            );

        return Number.isFinite(value)
            ? value
            : 0;
    }

    static #candidatePriority(
        element
    ) {
        return {
            menu:
                SpeechMenu
                    .#speechIndex(
                        element.closest(
                            "speech-menu"
                        )
                    ),
            command:
                SpeechMenu
                    .#speechIndex(
                        element
                    )
        };
    }

    static #sortCandidates(
        elements
    ) {
        return elements
            .map(
                (element, order) => ({
                    element,
                    order,
                    priority:
                        SpeechMenu
                            .#candidatePriority(
                                element
                            )
                })
            )
            .sort(
                (left, right) =>
                    right.priority.menu -
                        left.priority.menu ||
                    right.priority.command -
                        left.priority.command ||
                    left.order -
                        right.order
            )
            .map(
                item =>
                    item.element
            );
    }

    static #targetIsAvailable(
        target
    ) {
        if (!(target instanceof Element)) {
            return false;
        }

        if (
            target.matches?.(
                "[hidden], [inert], [aria-hidden='true'], :disabled"
            )
        ) {
            return false;
        }

        if (
            target.closest?.(
                "[hidden], [inert], [aria-hidden='true']"
            )
        ) {
            return false;
        }

        const details =
            target.closest?.(
                "details"
            );

        if (
            details &&
            !details.open
        ) {
            return false;
        }

        const popover =
            target.closest?.(
                "[popover]"
            );

        if (
            popover &&
            !SpeechMenu
                .#openPopover(
                    popover
                )
        ) {
            return false;
        }

        for (
            let current = target;
            current &&
                current !==
                    document.documentElement;
            current =
                current.parentElement
        ) {
            const dialog =
                current.matches?.("dialog")
                    ? current
                    : undefined;

            if (
                dialog &&
                !dialog.open
            ) {
                return false;
            }

            try {
                const style =
                    getComputedStyle(
                        current
                    );

                if (
                    style.display ===
                        "none" ||
                    style.visibility ===
                        "hidden" ||
                    style.visibility ===
                        "collapse"
                ) {
                    return false;
                }
            }
            catch {}
        }

        return true;
    }

    static #commandAllowedWhileSleeping(element) {
        return !SpeechMenu.#sleeping || element?.dataset?.speechSystemCommand === "wake" ||
            element?.getAttribute?.("speech-function") === "SpeechMenu.wake";
    }

    static #candidateStateAvailable(
        element,
        projected = false
    ) {
        if (!SpeechMenu.#commandAllowedWhileSleeping(element)) return false;
        if (element && !SpeechMenu.#surfaceAcceptsCommand(element)) return false;
        const primed = projected || SpeechMenu.#isPrimed(element);
        if (
            !element || !element.isConnected ||
            (!primed && element.hasAttribute(
                "hidden"
            )) ||
            element.hasAttribute(
                "disabled"
            ) ||
            (!primed && element.hasAttribute(
                "inert"
            )) ||
            (!primed && element.getAttribute(
                "aria-hidden"
            ) === "true")
        ) {
            return false;
        }

        const authorization = element.getAttribute("speech-authorized");
        if (authorization) {
            const resolved = SpeechMenu.#resolve(authorization);
            try {
                if (!resolved || resolved.fn.call(resolved.owner, element) !== true) return false;
            } catch { return false; }
        }
        // Projected contexts bypass UI readiness, never disabled/authorization.
        if (primed) {
            const targets = SpeechMenu.#resolveSpeechTarget(element).elements;
            // A command with semantic availability uses the shared state;
            // its representative pointer target may intentionally be disabled.
            if (!element.hasAttribute("speech-available") && targets.length &&
                targets.every(target => target.matches?.(":disabled, [disabled]"))) return false;
            return true;
        }

        if (
            element.dataset
                ?.speechIntent ===
                "confirm"
        ) {
            const context =
                element.closest(
                    "dialog, [popover], details"
                ) ||
                element.parentElement;

            const okAllowed =
                context?.allowOk !==
                    false;

            if (!okAllowed) {
                return false;
            }
        }

        const availability =
            element.getAttribute(
                "speech-available"
            );

        if (availability) {
            const resolved =
                SpeechMenu.#resolve(
                    availability
                );

            if (!resolved) {
                return false;
            }

            try {
                if (
                    resolved.fn.call(
                        resolved.owner,
                        element
                    ) !== true
                ) {
                    return false;
                }
            }
            catch {
                return false;
            }

            /*
             * An explicit semantic availability function is authoritative.
             * data-speech-target remains useful for training and response
             * presentation, but it must not veto a command whose semantic
             * runtime state says it is available.
             */
            return true;
        }

        /*
         * Confirm/cancel targets are retained as command metadata for
         * training and response presentation.  Their runtime scope comes
         * from the active speech context instead: confirm is gated above by
         * allowOk.  A shared training target must not make a contextual
         * OK/Cancel command unavailable merely because that representative
         * target is on another surface.
         */
        const intent =
            element.dataset
                ?.speechIntent;

        if (
            intent === "confirm" ||
            intent === "cancel"
        ) {
            return true;
        }

        const target =
            SpeechMenu
                .#resolveSpeechTarget(
                    element
                );

        if (!target.selector) {
            return true;
        }

        return target.elements
            .some(
                SpeechMenu
                    .#targetIsAvailable
            );
    }

    static #availableCandidates(projectedSurface) {
        const previous = SpeechMenu.#selectionState;
        SpeechMenu.#selectionState = previous || globalThis.WMOFInteractionState?.state;
        try {return SpeechMenu.#selectAvailableCandidates(projectedSurface);}
        finally {SpeechMenu.#selectionState = previous;}
    }

    static #selectAvailableCandidates(projectedSurface) {
        const dialog = projectedSurface === undefined
            ? (SpeechMenu.activeSurface !== document.body ? SpeechMenu.activeSurface : undefined) || [...document.querySelectorAll("dialog[open]:not([data-speech-passive])")].at(-1)
            : projectedSurface;
        const openContainers = dialog ? [] : [
            ...document.querySelectorAll("details[open]"),
            ...[...document.querySelectorAll("[popover], [speech-scope]")].filter(SpeechMenu.#openPopover)
        ];
        const all = SpeechMenu.#index().activeElements(dialog, openContainers);

        const system = [];
        const topLevel = [];
        const defaults = [];
        const contextual = [];
        const primed = [];

        for (const element of all) {
            if (
                !SpeechMenu
                    .#candidateStateAvailable(
                        element, projectedSurface !== undefined
                    )
            ) {
                continue;
            }

            if (SpeechMenu.#isPrimed(element)) {
                primed.push(element);
                continue;
            }

            const modal =
                SpeechMenu
                    .#effectiveModal(
                        element
                    );

            if (modal === "system") {
                system.push(element);
            }
            else if (modal === "top-level") {
                topLevel.push(element);
            }
            else if (modal === "default") {
                defaults.push(element);
            }
            else {
                contextual.push(element);
            }
        }

        const result = [];
        const seen = new Set();
        const append =
            elements => {
                for (
                    const element of
                    SpeechMenu
                        .#sortCandidates(
                            elements
                        )
                ) {
                    if (seen.has(element)) {
                        continue;
                    }

                    seen.add(element);
                    result.push(element);
                }
            };

        if (SpeechMenu.#sleeping) {
            append(system.filter(SpeechMenu.#commandAllowedWhileSleeping));
            return result;
        }

        append(system);
        append(topLevel);

        if (dialog) {
            append(
                contextual.filter(
                    element =>
                        dialog.contains(
                            element
                        )
                )
            );

            append(defaults);
            append(primed);
            if(SpeechMenu.#surfaceHandlers.get(dialog)?.inheritCommands){
                const frames=SpeechMenu.#surfaceFrames(),index=frames.findIndex(frame=>frame.surface===dialog);
                const underlying=(index<0?frames.at(-1):frames[index-1])?.surface || null;
                append(SpeechMenu.#availableCandidates(underlying));
            }
            return result;
        }

        append(defaults);
        append(primed);

        for (const container of openContainers) {
            append(
                contextual.filter(
                    element =>
                        container.contains(
                            element
                        )
                )
            );
        }

        append(
            contextual.filter(
                element => {
                    if (
                        element.closest(
                            "dialog"
                        )
                    ) {
                        return false;
                    }

                    if (
                        element.closest(
                            "details"
                        )
                    ) {
                        return false;
                    }

                    if (
                        element.closest(
                            "[popover], [speech-scope]"
                        )
                    ) {
                        return false;
                    }

                    return true;
                }
            )
        );

        return result;
    }

    static #stripRegexAnchors(
        source
    ) {
        let text =
            String(source || "")
                .trim();

        if (text.startsWith("^")) {
            text = text.slice(1);
        }

        if (
            text.endsWith("$") &&
            !text.endsWith("\\$")
        ) {
            text = text.slice(0, -1);
        }

        return text;
    }

    static #splitPhraseExclusions(
        source
    ) {
        const text =
            String(source || "")
                .trim();

        const prefix =
            "^(?!(?:";
        const marker =
            ")$)(?:";
        const suffix =
            ")$";

        if (
            text.startsWith(prefix) &&
            text.endsWith(suffix)
        ) {
            const markerIndex =
                text.indexOf(
                    marker,
                    prefix.length
                );

            if (markerIndex >= 0) {
                const raw =
                    text.slice(
                        prefix.length,
                        markerIndex
                    );

                const exclusions = [];
                let current = "";

                for (
                    let index = 0;
                    index < raw.length;
                    index++
                ) {
                    const character =
                        raw[index];

                    if (
                        character === "\\" &&
                        index + 1 <
                            raw.length
                    ) {
                        current +=
                            character +
                            raw[++index];
                        continue;
                    }

                    if (character === "|") {
                        exclusions.push(
                            current
                        );
                        current = "";
                        continue;
                    }

                    current +=
                        character;
                }

                if (current) {
                    exclusions.push(
                        current
                    );
                }

                return {
                    base:
                        text.slice(
                            markerIndex +
                                marker.length,
                            -suffix.length
                        ),
                    exclusions:
                        exclusions.filter(
                            Boolean
                        )
                };
            }
        }

        return {
            base:
                SpeechMenu
                    .#stripRegexAnchors(
                        text
                    ),
            exclusions: []
        };
    }

    static #phraseExclusionSource(
        phrase
    ) {
        const text =
            String(phrase || "")
                .trim();

        if (!text) return "";

        const escape =
            value =>
                value.replace(
                    /[.*+?^${}()|[\]\\]/g,
                    "\\$&"
                );

        let result = "";
        let offset = 0;
        const slots =
            /<([A-Za-z_$][\w$]*)>/g;

        for (
            let match;
            (
                match =
                    slots.exec(text)
            );
        ) {
            result +=
                escape(
                    text.slice(
                        offset,
                        match.index
                    )
                );

            result += ".+";
            offset =
                match.index +
                match[0].length;
        }

        result +=
            escape(
                text.slice(
                    offset
                )
            );

        return result;
    }

    static #expandRegexSource(source, limit = 128) {
        if (typeof source !== "string") return [];
        const key = JSON.stringify([source, limit]);
        let result = SpeechMenu.#regexPhraseCache.get(key);
        if (!result) {
            result = SpeechMenu.#expandRegexSourceUncached(source, limit);
            if (SpeechMenu.#regexPhraseCache.size >= 512)
                SpeechMenu.#regexPhraseCache.delete(SpeechMenu.#regexPhraseCache.keys().next().value);
            SpeechMenu.#regexPhraseCache.set(key, result);
        }
        return result.slice();
    }

    static #expandRegexSourceUncached(
        source,
        limit = 128
    ) {
        if (typeof source !== "string") {
            return [];
        }

        const exclusionParts =
            SpeechMenu
                .#splitPhraseExclusions(
                    source
                );

        let text =
            exclusionParts.base;

        let exclusionRegex;

        if (
            exclusionParts
                .exclusions
                .length
        ) {
            try {
                exclusionRegex =
                    new RegExp(
                        "^(?:" +
                        exclusionParts
                            .exclusions
                            .join("|") +
                        ")$",
                        "i"
                    );
            }
            catch {}
        }

        let index = 0;

        const combine =
            (left, right) => {
                const output = [];

                for (const a of left) {
                    for (const b of right) {
                        output.push(a + b);

                        if (
                            output.length >=
                            limit
                        ) {
                            return output;
                        }
                    }
                }

                return output;
            };

        const placeholder =
            slotName =>
                "<" +
                (slotName || "value") +
                ">";

        const parseExpression =
            (
                stopCharacter,
                slotName
            ) => {
                const alternatives = [];
                let sequence = [""];

                while (index < text.length) {
                    const character =
                        text[index];

                    if (
                        stopCharacter &&
                        character ===
                            stopCharacter
                    ) {
                        break;
                    }

                    if (character === "|") {
                        alternatives.push(
                            ...sequence
                        );
                        sequence = [""];
                        index++;
                        continue;
                    }

                    let atom;

                    if (character === "(") {
                        index++;

                        let name;

                        if (
                            text.slice(
                                index,
                                index + 2
                            ) === "?:"
                        ) {
                            index += 2;
                        }
                        else if (
                            text.slice(
                                index,
                                index + 2
                            ) === "?<"
                        ) {
                            const close =
                                text.indexOf(
                                    ">",
                                    index + 2
                                );

                            if (close > index) {
                                name =
                                    text.slice(
                                        index + 2,
                                        close
                                    );
                                index =
                                    close + 1;
                            }
                        }

                        atom =
                            parseExpression(
                                ")",
                                name ||
                                    slotName
                            );

                        if (
                            text[index] ===
                            ")"
                        ) {
                            index++;
                        }
                    }
                    else if (
                        character === "["
                    ) {
                        const close =
                            text.indexOf(
                                "]",
                                index + 1
                            );

                        if (close < 0) {
                            atom = [
                                placeholder(
                                    slotName
                                )
                            ];
                            index++;
                        }
                        else {
                            const body =
                                text.slice(
                                    index + 1,
                                    close
                                );

                            atom =
                                /^[A-Za-z0-9]+$/
                                    .test(body)
                                    ? [...body]
                                    : [
                                        placeholder(
                                            slotName
                                        )
                                    ];

                            index =
                                close + 1;
                        }
                    }
                    else if (
                        character === "\\"
                    ) {
                        const escaped =
                            text[index + 1];

                        if (!escaped) {
                            atom = ["\\"];
                            index++;
                        }
                        else {
                            atom = [
                                escaped === "s"
                                    ? " "
                                    : escaped
                            ];
                            index += 2;
                        }
                    }
                    else if (
                        character === "."
                    ) {
                        atom = [
                            placeholder(
                                slotName
                            )
                        ];
                        index++;
                    }
                    else {
                        atom = [character];
                        index++;
                    }

                    const quantifier =
                        text[index];

                    if (quantifier === "?") {
                        atom = [
                            "",
                            ...atom
                        ];
                        index++;
                    }
                    else if (
                        quantifier === "+" ||
                        quantifier === "*"
                    ) {
                        index++;
                    }
                    else if (
                        quantifier === "{"
                    ) {
                        const close =
                            text.indexOf(
                                "}",
                                index + 1
                            );

                        if (close >= 0) {
                            index =
                                close + 1;
                        }
                    }

                    sequence =
                        combine(
                            sequence,
                            atom
                        );

                    if (
                        sequence.length >=
                        limit
                    ) {
                        break;
                    }
                }

                alternatives.push(
                    ...sequence
                );

                return [
                    ...new Set(
                        alternatives
                    )
                ].slice(0, limit);
            };

        return parseExpression()
            .map(
                phrase =>
                    phrase
                        .replace(
                            /\s+/g,
                            " "
                        )
                        .trim()
            )
            .filter(Boolean)
            .filter(
                phrase =>
                    !exclusionRegex ||
                    !exclusionRegex
                        .test(
                            phrase
                        )
            )
            .filter(
                (
                    phrase,
                    phraseIndex,
                    phrases
                ) =>
                    phrases.indexOf(
                        phrase
                    ) ===
                    phraseIndex
            )
            .slice(0, limit);
    }

    static #canonicalMatchTranscript(
        element,
        text,
        groups,
        matchingMode
    ) {
        if (
            matchingMode !==
                "compact"
        ) {
            return text;
        }

        const values =
            groups &&
            typeof groups ===
                "object"
                ? groups
                : {};

        const compact =
            SpeechMenu
                .#compactTranscript(
                    text
                );

        for (
            const phrase of
            SpeechMenu
                .#expandRegexSource(
                    element
                        .getAttribute(
                            "speech-pattern"
                        ) ||
                    ""
                )
        ) {
            const candidate =
                SpeechMenu
                    .#normalizeTranscript(
                        String(
                            phrase ||
                            ""
                        )
                            .replace(
                                /<([A-Za-z_$][\w$]*)>/g,
                                (
                                    token,
                                    name
                                ) =>
                                    values[
                                        name
                                    ] ??
                                    token
                            )
                    );

            if (
                /<[^>]+>/.test(
                    candidate
                )
            ) {
                continue;
            }

            if (
                SpeechMenu
                    .#compactTranscript(
                        candidate
                    ) ===
                    compact
            ) {
                return candidate;
            }
        }

        return text;
    }

    static #prepare(
        element,
        force = false
    ) {
        const source =
            element.getAttribute(
                "speech-pattern"
            );

        if (!source) return false;

        if (
            force ||
            element.speechPatternSource !==
                source
        ) {
            try {
                element.speechPattern =
                    new RegExp(
                        source,
                        "gi"
                    );

                element.speechCompactPattern =
                    new RegExp(
                        SpeechMenu
                            .#whitespaceTolerantSource(
                                source
                            ),
                        "gi"
                    );

                element.speechPatternSource =
                    source;
            }
            catch {
                SpeechMenu.#emit(
                    "speechMenuPatternInvalid",
                    {
                        speechMenuElement:
                            element,
                        component:
                            "speech-pattern",
                        message:
                            "Invalid speech-pattern regular expression."
                    }
                );

                return false;
            }
        }

        const speechFunction =
            element.getAttribute(
                "speech-function"
            );

        const target =
            SpeechMenu.#resolve(
                speechFunction
            );

        if (!target) {
            SpeechMenu.#emit(
                "speechMenuFunctionNotFound",
                {
                    speechMenuElement:
                        element,
                    component:
                        "speech-function",
                    functionName:
                        element.getAttribute(
                            "speech-function"
                        ),
                    message:
                        "The speech function was not found."
                }
            );

            return false;
        }

        element.speechFunc =
            target.fn;

        element.speechFuncThis =
            target.owner;

        element.speechParameterFunc =
            target.fn;

        const actionName =
            speechFunction
                .match(
                    /^WMOFActions\.([A-Za-z_$][\w$]*)$/
                )
                ?.[1];

        if (actionName) {
            const implementation =
                globalThis
                    .WMOFActionFunctions
                    ?.getImplementation?.(
                        actionName
                    );

            if (
                typeof implementation ===
                    "function"
            ) {
                element.speechParameterFunc =
                    implementation;
            }
        }

        const preprocNames = (element.getAttribute("speech-preproc") || "")
            .split(",").map(name => name.trim()).filter(Boolean);
        if (!preprocNames.length) {
            delete element.speechPreprocFunc;
            delete element.speechPreprocFuncs;
            return true;
        }
        const preprocessors = [];
        for (const preprocName of preprocNames) {
            const preproc = SpeechMenu.#resolve(preprocName);
            if (!preproc) {
                delete element.speechPreprocFunc;
                delete element.speechPreprocFuncs;
                SpeechMenu.#emit("speechMenuFunctionNotFound", {
                    speechMenuElement: element, component: "speech-preproc",
                    functionName: preprocName, message: "The speech preprocessor was not found."
                });
                return false;
            }
            preprocessors.push(preproc.fn.bind(preproc.owner));
        }
        element.speechPreprocFuncs = preprocessors;
        element.speechPreprocFunc = async (text, context) => {
            if (typeof text !== "string") {
                throw new TypeError(
                    "Speech preprocessing input must be a string."
                );
            }

            for (const preprocessor of preprocessors) {
                // Do not run later stages when this recognition attempt is obsolete.
                if (context?.signal?.aborted) {
                    return text;
                }

                const result = await preprocessor(text, context);

                if (context?.signal?.aborted) {
                    return text;
                }

                // A preprocessor may explicitly reject a provisional
                // candidate with false. Stop the chain; #processElement treats
                // that sentinel as a rejected candidate. Successful transforms
                // must always remain strings.
                if (result === false) {
                    return false;
                }

                if (typeof result !== "string") {
                    throw new TypeError(
                        "Each speech preprocessor must return a string or false to reject a candidate."
                    );
                }

                // Each stage transforms the input for the next stage.
                text = result;
            }

            return text;
        };
        return true;
    }

    static #resolve(source) {
        if (
            typeof source !== "string" ||
            !source.trim()
        ) {
            return undefined;
        }

        const path =
            source
                .trim()
                .replace(
                    /\[['"]([A-Za-z_$][\w$]*)['"]\]/g,
                    ".$1"
                )
                .replace(
                    /\[([A-Za-z_$][\w$]*)\]/g,
                    ".$1"
                )
                .split(".");

        if (
            !path.every(
                part =>
                    /^[A-Za-z_$][\w$]*$/
                        .test(part)
            )
        ) {
            return undefined;
        }

        let owner =
            window;

        for (
            let index = 0;
            index < path.length - 1;
            index++
        ) {
            owner =
                owner?.[
                    path[index]
                ];

            if (owner == null) {
                return undefined;
            }
        }

        const fn =
            owner?.[
                path.at(-1)
            ];

        return typeof fn === "function"
            ? {fn, owner}
            : undefined;
    }

    static #resolveSpeechTarget(
        element
    ) {
        const selector =
            element.getAttribute(
                "data-speech-target"
            );

        if (!selector) {
            return {
                selector:
                    undefined,
                element:
                    undefined,
                elements: []
            };
        }

        try {
            const elements =
                [
                    ...document
                        .querySelectorAll(
                            selector
                        )
                ];

            return {
                selector,
                element:
                    elements[0] ||
                    undefined,
                elements
            };
        }
        catch {
            return {
                selector,
                element:
                    undefined,
                elements: []
            };
        }
    }

    static async #completeSpeechExecution(
        {
            element,
            speechMenuElement,
            utteranceId,
            transcript,
            canonicalTranscript,
            argumentValues,
            target,
            responseSession,
            outcomeValue,
            executionStartedAt,
            commandContext = null
        }
    ) {
        try {
            const outcome =
                await outcomeValue;

            if (outcome === false) {
                globalThis
                    .WMOFPresentationSetters
                    ?.cancelSpeechResponse?.(
                        responseSession
                    );

                SpeechMenu.#emit(
                    "speechCommandRejected",
                    {
                        utteranceId,
                        executionContext: commandContext,
                        commandId: element.getAttribute("data-speech-editor-id") || element.id || SpeechMenu.#webSpeechCommandIds.get(element),
                        commandElement:
                            element,
                        speechMenuElement,
                        transcript,
                        canonicalTranscript
                    }
                );

                return false;
            }

            // Deferred presentation must never hold command execution/locks.
            // The accepted action returns immediately; its owned result can
            // arrive after queued speech is ready to plan the displayed value.
            const deferredResponse = outcome?.speechResponse;
            const response = await deferredResponse;
            if (deferredResponse?.then && !response) {
                globalThis.WMOFPresentationSetters?.cancelSpeechResponse?.(responseSession);
                return true;
            }
            const dictatedResponse = response?.type === "dictation" ? response : undefined;
            const dictatedText =
                String(
                    dictatedResponse
                        ?.value ??
                    ""
                ).trim();

            if (dictatedText) {
                globalThis
                    .WMOFPresentationSetters
                    ?.cancelSpeechResponse?.(
                        responseSession
                    );

                globalThis
                    .WMOFPresentationSetters
                    ?.presentSpeechDictation?.(
                        dictatedResponse,
                        {
                            commandElement:
                                element,
                            utteranceId
                        }
                    );
            }
            else {
                await Promise.resolve();

                if (
                    target.element &&
                    typeof requestAnimationFrame ===
                        "function"
                ) {
                    await new Promise(
                        resolve =>
                            requestAnimationFrame(
                                () =>
                                    resolve()
                            )
                    );
                }

                globalThis
                    .WMOFPresentationSetters
                    ?.finishSpeechResponse?.(
                        responseSession,
                        {
                            commandElement:
                                element,
                            targetSelector:
                                target.selector,
                            targetElements:
                                target.elements,
                            utteranceId
                        }
                    );
            }

            SpeechMenu.#emit(
                "speechCommandExecuted",
                {
                    utteranceId,
                    executionContext: commandContext,
                    commandId: element.getAttribute("data-speech-editor-id") || element.id || SpeechMenu.#webSpeechCommandIds.get(element),
                    utteranceStartedAt:
                        executionStartedAt,
                    commandElement:
                        element,
                    speechMenuElement,
                    transcript,
                    canonicalTranscript,
                    arguments:
                        argumentValues.slice(),
                    targetSelector:
                        target.selector,
                    targetElement:
                        target.element,
                    targetElements:
                        target.elements.slice()
                }
            );

            SpeechMenu.#emit(
                "command",
                {
                    speechMenuElement:
                        element,
                    transcript,
                    canonicalTranscript,
                    utteranceId
                }
            );

            return true;
        }
        catch (error) {
            globalThis
                .WMOFPresentationSetters
                ?.cancelSpeechResponse?.(
                    responseSession
                );

            SpeechMenu.#emit(
                "speechMenuCommandError",
                {
                    speechMenuElement:
                        element,
                    error,
                    utteranceId
                }
            );

            return false;
        }
    }

    static async #processElement(
        element,
        transcript,
        utteranceId,
        speechMenuElement,
        execute = true,
        signal,
        executionStartedAt,
        awaitCompletion = false,
        quietProvisional = false,
        executionMetadata
    ) {
        if (signal?.aborted || !SpeechMenu.#commandAllowedWhileSleeping(element)) {
            return false;
        }

        if (
            !SpeechMenu.#prepare(
                element
            )
        ) {
            return false;
        }

        let text =
            transcript;

        const correction =
            SpeechMenu
                .#applyCorrection(
                    element,
                    text
                );

        if (correction) {
            text =
                correction.corrected;
        }

        let preprocessing;

        try {
            if (
                element.speechPreprocFunc
            ) {
                text = globalThis.WMOFLanguagePack?.preprocess(text,
                    element.getAttribute("data-speech-preproc-definition") || element.getAttribute("data-speech-preproc-id")) ?? text;
                const processed =
                    await Promise.resolve(
                        element.speechPreprocFunc(
                            text,
                            {
                                kind:
                                    element.getAttribute(
                                        "speech-preproc-context"
                                    ),
                                field:
                                    element.getAttribute(
                                        "speech-preproc-field"
                                    ),
                                pattern:
                                    element.getAttribute(
                                        "speech-pattern"
                                    ),
                                provisional:
                                    !execute,
                                signal
                            }
                        )
                    );

                if (signal?.aborted) {
                    return false;
                }

                if (
                    typeof processed !==
                    "string"
                ) {
                    return false;
                }

                if (
                    processed !== text
                ) {
                    let contextChange;

                    let prefixLength = 0;
                    const sharedLength =
                        Math.min(
                            text.length,
                            processed.length
                        );

                    while (
                        prefixLength <
                            sharedLength &&
                        text[
                            prefixLength
                        ] ===
                            processed[
                                prefixLength
                            ]
                    ) {
                        prefixLength++;
                    }

                    let originalSuffix =
                        text.length;
                    let processedSuffix =
                        processed.length;

                    while (
                        originalSuffix >
                            prefixLength &&
                        processedSuffix >
                            prefixLength &&
                        text[
                            originalSuffix -
                                1
                        ] ===
                            processed[
                                processedSuffix -
                                    1
                            ]
                    ) {
                        originalSuffix--;
                        processedSuffix--;
                    }

                    const sourceText =
                        text.slice(
                            prefixLength,
                            originalSuffix
                        );
                    const processedValue =
                        processed.slice(
                            prefixLength,
                            processedSuffix
                        );

                    if (
                        sourceText ||
                        processedValue
                    ) {
                        contextChange = {
                            field:
                                element.getAttribute(
                                    "speech-preproc-field"
                                ) ||
                                undefined,
                            kind:
                                element.getAttribute(
                                    "speech-preproc-context"
                                ) ||
                                undefined,
                            sourceStart:
                                prefixLength,
                            sourceEnd:
                                originalSuffix,
                            sourceText,
                            processedStart:
                                prefixLength,
                            processedEnd:
                                processedSuffix,
                            processedValue
                        };
                    }

                    preprocessing = {
                        utteranceId,
                        commandElement:
                            element,
                        speechMenuElement,
                        originalText:
                            text,
                        processedText:
                            processed,
                        contextChange,
                        provisional:
                            !execute
                    };
                }

                text =
                    processed;
            }
        }
        catch (error) {
            if (
                signal?.aborted ||
                error?.name ===
                    "AbortError"
            ) {
                return false;
            }

            SpeechMenu.#emit(
                "speechMenuCommandError",
                {
                    speechMenuElement:
                        element,
                    error,
                    utteranceId
                }
            );

            return false;
        }

        const args =
            new ParameterParser(
                element.speechParameterFunc ||
                element.speechFunc
            );

        let matched =
            false;

        let matchingMode =
            "normal";

        let matchedGroups =
            {};

        for (
            const candidate of
            [
                {
                    regex:
                        element.speechPattern,
                    mode:
                        "normal"
                },
                {
                    regex:
                        element
                            .speechCompactPattern,
                    mode:
                        "compact"
                }
            ]
        ) {
            const regex =
                candidate.regex;

            if (!regex) continue;

            regex.lastIndex = 0;

            let result;

            while (
                (
                    result =
                        regex.exec(text)
                ) !== null
            ) {
                matched = true;
                matchingMode =
                    candidate.mode;

                const values =
                    result.groups ||
                    {};

                matchedGroups = {
                    ...values
                };

                const named =
                    new Set(
                        Object
                            .values(
                                result.groups ||
                                {}
                            )
                            .filter(
                                value =>
                                    value !==
                                    undefined
                            )
                    );

                for (
                    const [name, value] of
                        Object.entries(
                            values
                        )
                ) {
                    if (!value) continue;

                    if (name === "_") {
                        args.restArguments
                            ?.push(
                                ...SpeechMenu
                                    .#list(
                                        value
                                    )
                            );
                    }
                    else if (
                        name.startsWith(
                            "_"
                        )
                    ) {
                        args.setArgument(
                            name.slice(1),
                            SpeechMenu.#list(
                                value
                            )
                        );
                    }
                    else {
                        args.setArgument(
                            name,
                            value
                        );
                    }
                }

                if (
                    args.restArguments
                ) {
                    for (
                        let index = 1;
                        index <
                            result.length;
                        index++
                    ) {
                        const value =
                            result[
                                index
                            ];

                        if (
                            value &&
                            !named.has(
                                value
                            )
                        ) {
                            args.restArguments
                                .push(
                                    SpeechMenu
                                        .#scalar(
                                            value
                                        )
                                );
                        }
                    }
                }

                if (
                    !result[0].length
                ) {
                    regex.lastIndex++;
                }
            }

            if (matched) {
                break;
            }
        }

        if (!matched) {
            return false;
        }

        const canonicalTranscript =
            SpeechMenu
                .#canonicalMatchTranscript(
                    element,
                    text,
                    matchedGroups,
                    matchingMode
                );

        const matchDetail = {
            utteranceId,
            commandElement:
                element,
            speechMenuElement,
            originalTranscript:
                transcript,
            transcript:
                text,
            canonicalTranscript,
            matchingMode,
            correctionId:
                correction?.correction
                    ?.id ||
                null,
            provisional:
                !execute
        };

        if (
            correction &&
            !quietProvisional
        ) {
            SpeechMenu.#emit(
                "speechCorrectionApplied",
                {
                    utteranceId,
                    commandElement:
                        element,
                    speechMenuElement,
                    correctionId:
                        correction
                            .correction
                            .id,
                    matchType:
                        correction
                            .correction
                            .matchType,
                    observed:
                        correction.original,
                    canonical:
                        correction.corrected
                }
            );
        }

        if (!quietProvisional) {
            SpeechMenu.#emit(
                "speechCommandMatched",
                matchDetail
            );

            if (speechMenuElement) {
                SpeechMenu.#emit(
                    "speechMenuMatched",
                    matchDetail
                );
            }

            if (preprocessing) {
                SpeechMenu.#emit(
                    "speechPreprocessed",
                    preprocessing
                );
            }
        }

        const argumentValues =
            args.argumentArray();

        const target =
            SpeechMenu
                .#resolveSpeechTarget(
                    element
                );

        if (!quietProvisional) {
            SpeechMenu.#emit(
                "speechArgumentsPrepared",
                {
                    utteranceId,
                commandElement:
                    element,
                speechMenuElement,
                transcript:
                    text,
                canonicalTranscript,
                arguments:
                    argumentValues.slice(),
                targetSelector:
                    target.selector,
                targetElement:
                    target.element,
                targetElements:
                    target.elements.slice(),
                    provisional:
                        !execute
                }
            );
        }

        if (!execute) {
            return {
                kind: "command",
                utteranceId,
                commandElement:
                    element,
                speechMenuElement,
                transcript:
                    text,
                canonicalTranscript,
                arguments:
                    argumentValues.slice(),
                targetSelector:
                    target.selector,
                targetElement:
                    target.element,
                targetElements:
                    target.elements.slice()
            };
        }

        // Preparation may have awaited while this attempt lost its right to act.
        if (signal?.aborted || executionMetadata?.canCommit?.() === false) return false;

        if (!SpeechMenu.#commandAllowedWhileSleeping(element)) return false;
        const beforeCommand=SpeechMenu.#surfaceHandlers.get(SpeechMenu.activeSurface)?.beforeCommand;
        if(beforeCommand && SpeechMenu.#candidateStateAvailable(element,true))
            await beforeCommand(element);
        if(signal?.aborted || executionMetadata?.canCommit?.() === false ||
            !SpeechMenu.#commandAllowedWhileSleeping(element))return false;

        const responseSession =
            globalThis
                .WMOFPresentationSetters
                ?.beginSpeechResponse?.({
                    commandElement:
                        element,
                    targetSelector:
                        target.selector,
                    targetElements:
                        target.elements
                });

        try {
            const utterance =
                SpeechMenu.#utterance
                    ?.id ===
                        utteranceId
                    ? SpeechMenu.#utterance
                    : SpeechMenu
                        .#finishedUtterances
                        .get(
                            utteranceId
                        );

            const previousExecutionContext =
                SpeechMenu
                    .#executionContext;

            SpeechMenu.#executionContext =
                Object.freeze({
                    utteranceId,
                    transcript:
                        text,
                    arguments: Object.freeze(argumentValues.slice()),
                    utteranceStartedAt:
                        executionStartedAt ||
                        utterance
                            ?.wallStartedAt,
                    chain: executionMetadata?.independent ? false : executionMetadata?.chain === true || utterance?.commandChainExecuting === true,
                    operation: executionMetadata?.independent ? undefined : executionMetadata?.operation || utterance?.operation,
                    chainContext: executionMetadata?.chainContext || utterance?.digestExecutingContext,
                    chainSurface: executionMetadata?.chainSurface,
                    skippable: element.hasAttribute("speech-skippable") && element.getAttribute("speech-skippable") !== "false",
                    hasContinuation: executionMetadata?.hasContinuation,
                    nextCommand: executionMetadata?.nextCommand,
                    commandContext: executionMetadata?.commandContext ?? null,
                    isFinal: executionMetadata?.isFinal,
                    ownsProjectedSurface: executionMetadata?.ownsProjectedSurface,
                    persist: element.hasAttribute("speech-persist") && element.getAttribute("speech-persist") !== "false"
                });

            const feedbackContext = SpeechMenu.#executionContext;
            const feedbackSnapshot = SpeechMenu.#feedbackAdapter?.capture?.(element, feedbackContext);
            let outcomeValue;

            try {
                outcomeValue =
                    element
                        .speechFunc
                        .apply(
                            element.speechFuncThis,
                            argumentValues
                        );
            }
            finally {
                SpeechMenu.#executionContext =
                    previousExecutionContext;
            }

            if (outcomeValue?.then) {
                outcomeValue = Promise.resolve(outcomeValue).then(result => {
                    SpeechMenu.#commandFeedback(element, feedbackContext, feedbackSnapshot, result, utterance);
                    return result;
                });
            } else SpeechMenu.#commandFeedback(element, feedbackContext, feedbackSnapshot, outcomeValue, utterance);

            if (outcomeValue === false) {
                globalThis
                    .WMOFPresentationSetters
                    ?.cancelSpeechResponse?.(
                        responseSession
                    );

                return false;
            }

            SpeechMenu.#emit(
                "speechCommandDispatched",
                {
                    utteranceId,
                    executionContext: feedbackContext.commandContext ?? null,
                    commandId: element.getAttribute("data-speech-editor-id") || element.id || SpeechMenu.#webSpeechCommandIds.get(element),
                    commandElement:
                        element,
                    speechMenuElement,
                    transcript:
                        text,
                    canonicalTranscript,
                    arguments:
                        argumentValues.slice(),
                    targetSelector:
                        target.selector,
                    targetElement:
                        target.element,
                    targetElements:
                        target.elements.slice()
                }
            );

            // A chain depends on the action result, not on a response paint.
            // Presentation continues independently after logical completion.
            if (awaitCompletion && executionMetadata?.chain) outcomeValue = await outcomeValue;

            const completion =
                SpeechMenu
                    .#completeSpeechExecution({
                        element,
                        speechMenuElement,
                        utteranceId,
                        transcript:
                            text,
                        canonicalTranscript,
                        argumentValues:
                            argumentValues.slice(),
                        target: {
                            selector:
                                target.selector,
                            element:
                                target.element,
                            elements:
                                target.elements.slice()
                        },
                        responseSession,
                        outcomeValue,
                        commandContext: feedbackContext.commandContext ?? null,
                        executionStartedAt: executionStartedAt || utterance?.wallStartedAt
                    });

            if (awaitCompletion && !executionMetadata?.chain) {
                return Boolean(
                    await completion
                );
            }

            void completion;

            /*
             * Recognition commitment ends at dispatch, not at action
             * completion. The action promise may continue with UI work,
             * chimes, TTS, network requests, or other asynchronous side
             * effects while the recognizer accepts and commits later
             * speech independently.
             */
            return outcomeValue !== false;
        }
        catch (error) {
            SpeechMenu.#emit(
                "speechMenuCommandError",
                {
                    speechMenuElement:
                        element,
                    error,
                    utteranceId
                }
            );

            return false;
        }
    }

    static #list(value) {
        return value
            .split(
                SpeechMenu.#separator
            )
            .map(
                part =>
                    part.trim()
            )
            .filter(Boolean)
            .map(
                SpeechMenu.#scalar
            );
    }

    static #scalar(value) {
        const number =
            Number(value);

        return value.trim() &&
            Number.isFinite(number)
                ? number
                : value;
    }

    static async #releaseCapture({preserveCommands=false}={}) {
        SpeechMenu.#externalCapture=false;
        SpeechMenu.#clearPrimed();
        if (!preserveCommands && SpeechMenu.#utterance) SpeechMenu.#utterance.chainCanceled = true;
        const captureNode =
            SpeechMenu.#captureNode;

        SpeechMenu.#captureNode =
            undefined;

        if (captureNode) {
            try {
                captureNode.port
                    .removeEventListener(
                        "message",
                        SpeechMenu.#onAudioWorkletMessage
                    );
            }
            catch {}

            try {
                captureNode.disconnect();
            }
            catch {}
        }

        try {
            SpeechMenu.#sourceNode
                ?.disconnect();
        }
        catch {}

        SpeechMenu.#sourceNode =
            undefined;

        try {
            SpeechMenu.#silentGain
                ?.disconnect();
        }
        catch {}

        SpeechMenu.#silentGain =
            undefined;

        const recognizer =
            SpeechMenu.#recognizer;

        SpeechMenu.#recognizer =
            undefined;

        if (recognizer) {
            try {
                recognizer.removeEventListener(
                    "transcript",
                    SpeechMenu.#onSherpaTranscript
                );
                recognizer.removeEventListener(
                    "error",
                    SpeechMenu.#onSherpaError
                );
                recognizer.removeEventListener(
                    "status",
                    SpeechMenu.#onSherpaStatus
                );
                recognizer.removeEventListener(
                    "utteranceEnded",
                    SpeechMenu.#onSherpaUtteranceEnded
                );
                recognizer.close();
            }
            catch {}
        }

        const vad =
            SpeechMenu.#vad;

        SpeechMenu.#vad =
            undefined;

        if (vad) {
            try {
                vad.removeEventListener(
                    "speechStart",
                    SpeechMenu.#onVadSpeechStart
                );
                vad.removeEventListener(
                    "speechEnd",
                    SpeechMenu.#onVadSpeechEnd
                );
                vad.removeEventListener(
                    "error",
                    SpeechMenu.#onVadError
                );
                vad.removeEventListener(
                    "status",
                    SpeechMenu.#onVadStatus
                );
                vad.close();
            }
            catch {}
        }

        const stream =
            SpeechMenu.#stream;

        SpeechMenu.#stream =
            undefined;

        SpeechMenu.#micTrack =
            undefined;

        if (stream) {
            for (
                const track of
                    stream.getTracks()
            ) {
                try {
                    track.stop();
                }
                catch {}
            }
        }

        const context =
            SpeechMenu.#audioContext;

        SpeechMenu.#audioContext =
            undefined;

        if (
            context &&
            context.state !== "closed"
        ) {
            try {
                await context.close();
            }
            catch {}
        }

        SpeechMenu.#preRollFrames =
            [];

        SpeechMenu.#preRollSamples =
            0;

        if(!preserveCommands) await Promise.all([...SpeechMenu.#finishedUtterances.values()].map(utterance =>
            utterance.operation?.cancel(new DOMException("Speech recognition stopped.", "AbortError"))));
        SpeechMenu.#finishedUtterances
            .clear();

        SpeechMenu.#utterance =
            undefined;
    }
}

globalThis.SpeechMenu = SpeechMenu;
globalThis.SpeechLanguageController?.refreshCollectors();
