(() => {
    "use strict";
    const scriptURL = document.currentScript?.src || new URL("AsyncPersistence.js", location.href).href;
    const workerURL = new URL("PersistenceWorker.js", scriptURL);
    workerURL.search = new URL(scriptURL).search;
    class AsyncPersistence extends EventTarget {
        #worker; #requests = new Map(); #nextId = 0; #cache = new Map(); #queue = Promise.resolve();
        #ready; #legacyReady; #legacyStorage; #failure; #initializationFailed = false;
        constructor({worker = new Worker(workerURL)} = {}) {
            super(); this.#worker = worker;
            worker.addEventListener("message", ({data}) => {
                const request = this.#requests.get(data.id); if (!request) return;
                this.#requests.delete(data.id);
                globalThis.WMOFCoordinator?.endEvent(request.event, data.error ? "failed" : "completed", data.error);
                if (data.error) {
                    const error = new Error(data.error);error.name = data.errorName || "Error";error.retryable = data.retryable === true;
                    request.reject(error);
                } else request.resolve(data.result);
            });
            worker.addEventListener("error", event => {
                this.#failure = new Error(event.message || "Browser storage is unavailable.");
                for (const request of this.#requests.values()) {globalThis.WMOFCoordinator?.endEvent(request.event, "failed", this.#failure);request.reject(this.#failure);}
                this.#requests.clear();
            });
            this.#loadEntries();
        }
        #loadEntries() {
            this.#initializationFailed = false;
            this.#ready = this.#request("entries").then(entries => {
                for (const [key, value] of entries) if (!this.#cache.has(key)) this.#cache.set(key, value);
            }).catch(error => {this.#initializationFailed = true; throw error;});
            this.#ready.catch(() => {});
            return this.#ready;
        }
        #ensureReady() {return this.#initializationFailed ? this.#loadEntries() : this.#ready;}
        #request(operation, key, value) {
            if (this.#failure) return Promise.reject(this.#failure);
            const id = ++this.#nextId;
            return new Promise((resolve, reject) => {
                const coordinator = globalThis.WMOFCoordinator;
                const event = coordinator?.beginEvent("persistence", {source: "storage", operation, parentId: coordinator.current?.owner?.event.id || coordinator.active?.owner?.event.id});
                this.#requests.set(id, {resolve, reject, event});
                try {this.#worker.postMessage({id, operation, key, value});}
                catch (error) {this.#requests.delete(id); coordinator?.endEvent(event, "failed", error); reject(error);}
            });
        }
        get ready() {return this.#ensureReady().then(() => this.#legacyReady || (this.#legacyStorage ? this.initializeLegacy(this.#legacyStorage) : undefined));}
        // This is an in-memory view; it never reads persistent storage.
        peek(key) {return this.#cache.get(key) ?? null;}
        async getItem(key) {await this.#ensureReady();if(!this.#cache.has(key))await this.ready;return this.peek(key);}
        setItem(key, value) {
            const previous = this.peek(key);
            const undo = () => previous === null ? this.#cache.delete(key) : this.#cache.set(key, previous);
            if (globalThis.WMOFStateTransactions?.stage(this, key, value, undo)) {
                this.#cache.set(key, value); return Promise.resolve(true);
            }
            return this.commit([[key, value]]);
        }
        setRecoveryItem(key, value) {
            // A recovery checkpoint must not roll back an otherwise valid trip
            // transition. Keep the latest copy in memory if the disk is full.
            // Bypass transactional staging/retries: the caller tracks durability
            // and retries this checkpoint without holding the interaction lock.
            const snapshot = structuredClone(value);
            const work = this.#queue.then(async () => {
                let persisted = false;
                try {await this.#ensureReady(); await this.#request("batch", undefined, [[key, snapshot]]); persisted = true;}
                catch {}
                this.#cache.set(key, snapshot);
                return persisted;
            });
            this.#queue = work.catch(() => {});
            return work;
        }
        commit(entries, signal) {

            const work = this.#queue.then(async () => {
                await this.#ensureReady();
                if (signal?.aborted) throw new DOMException("The state change was cancelled.", "AbortError");
                const persist = () => this.#request("batch", undefined, entries);
                if (globalThis.WMOFStateTransactions?.active) await globalThis.WMOFStateTransactions.retry(persist, {signal});
                else await persist();
                if (!signal?.aborted) for (const [key, value] of entries) this.#cache.set(key, value);
                return true;
            });
            this.#queue = work.catch(() => {});
            return work;
        }
        async removeItem(key) {
            const work = this.#queue.then(async () => {
                await this.#ensureReady(); await this.#request("delete", key); this.#cache.delete(key);
            });
            this.#queue = work.catch(() => {}); return work;
        }
        initializeLegacy(storage) {
            this.#legacyStorage = storage;
            if (!this.#legacyReady) {
                const work = this.#legacyReady = this.#importLegacy(storage);
                work.catch(() => {if (this.#legacyReady === work) this.#legacyReady = undefined;});
            }
            return this.#legacyReady;
        }
        async #importLegacy(storage) {
            await this.#ensureReady();
            const pause = () => new Promise(resolve => setTimeout(resolve, 0));
            // Legacy Web Storage can only be read on the window thread. Import it
            // once, between tasks, before interactive command handling starts.
            let length; try {storage.removeItem?.("wmof-recognizer-names-v1");length = storage.length;} catch {return;}
            for (let index = 0; index < length; index++) {
                await pause();
                const key = storage.key(index);
                if (!key || !key.startsWith("wmof.") || this.#cache.has(key)) continue;
                const value = storage.getItem(key);
                if (value !== null) await this.commit([[key, value]]);
            }
        }
        async flush() {await this.#queue;}
    }
    globalThis.AsyncPersistence = AsyncPersistence;
    globalThis.WMOFPersistence = new AsyncPersistence();
    try {globalThis.WMOFPersistence.initializeLegacy(localStorage).catch(() => {});} catch {}
})();
