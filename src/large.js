export const WORKER_THRESHOLD = 1024 * 1024;

// Keep page metadata separate from user keys. Structured clone preserves the
// references between this map and the corresponding arrays in the view.
export const windows = new WeakMap();

export class DocumentWorker {
  worker = new Worker(new URL('./document.worker.js', import.meta.url), { type: 'module' });
  pending = new Map();
  serial = 0;

  constructor() {
    this.worker.onmessage = ({ data }) => {
      const pending = this.pending.get(data.id);
      this.pending.delete(data.id);
      if (!pending) return;
      if (data.error) return pending.reject(new Error(data.error));
      for (const [value, meta] of data.meta) windows.set(value, meta);
      pending.resolve(data.view);
    };
    this.worker.onerror = () => this.close(new Error('Document worker failed to start.'));
  }

  // One active scan and only the newest waiting query.
  async search(options) {
    const token = this.latest = {};
    while (this.scan) {
      await this.scan.catch(() => {});
      if (this.latest !== token) throw new DOMException('Superseded', 'AbortError');
    }
    this.scan = this.request(options);
    try { return await this.scan; }
    finally { this.scan = null; }
  }

  request(options) {
    if (this.closed) return Promise.reject(this.closed);
    const id = ++this.serial;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker.postMessage({ id, ...options });
    });
  }

  close(reason = new DOMException('Document replaced', 'AbortError')) {
    this.closed = reason;
    this.worker.terminate();
    for (const { reject } of this.pending.values()) reject(reason);
    this.pending.clear();
  }
}
