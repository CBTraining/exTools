import {
  quantizeAndIndexFrame,
  type QuantizedFrameResult,
} from './frame-diff.js';
import type {
  QuantizeWorkerRequest,
  QuantizeWorkerResponse,
} from './quantize-worker.js';

interface PendingTask {
  req: QuantizeWorkerRequest;
  transfer: Transferable[];
  resolve: (result: QuantizedFrameResult) => void;
  reject: (err: Error) => void;
}

interface WorkerSlot {
  worker: Worker;
  busy: boolean;
  currentTask: PendingTask | null;
}

/**
 * Multi-core Web Worker pool for parallel GIF frame quantization & palette mapping.
 * Uses zero-copy ArrayBuffer transfers and gracefully falls back to inline execution
 * if Web Workers are unavailable.
 */
export class QuantizeWorkerPool {
  private readonly slots: WorkerSlot[] = [];
  private readonly queue: PendingTask[] = [];
  private nextTaskId = 1;
  private disposed = false;

  readonly workerCount: number;

  constructor(maxWorkers?: number) {
    const hw =
      typeof navigator !== 'undefined' && navigator.hardwareConcurrency
        ? navigator.hardwareConcurrency
        : 4;
    const desired = maxWorkers ?? Math.min(4, Math.max(1, hw - 1));

    if (typeof Worker !== 'undefined' && typeof chrome !== 'undefined' && chrome.runtime?.getURL) {
      const workerUrl = chrome.runtime.getURL('offscreen/quantize-worker.js');
      for (let i = 0; i < desired; i++) {
        try {
          const worker = new Worker(workerUrl, { type: 'module' });
          const slot: WorkerSlot = { worker, busy: false, currentTask: null };
          worker.onmessage = (ev: MessageEvent<QuantizeWorkerResponse>) => {
            this.onWorkerMessage(slot, ev.data);
          };
          worker.onerror = (ev) => {
            this.onWorkerError(
              slot,
              new Error(ev.message || 'Quantize worker crashed')
            );
          };
          this.slots.push(slot);
        } catch {
          break;
        }
      }
    }

    this.workerCount = this.slots.length;
  }

  processFrame(
    rgba: Uint8Array,
    changedMask: Uint8Array | null,
    width: number,
    height: number,
    maxColors: number,
    applyCpuDither: boolean
  ): Promise<QuantizedFrameResult> {
    if (this.disposed) {
      return Promise.reject(new Error('Worker pool disposed'));
    }

    // Inline fallback when Web Workers are unavailable (e.g., Node tests)
    if (this.slots.length === 0) {
      return Promise.resolve(
        quantizeAndIndexFrame(
          rgba,
          width,
          height,
          maxColors,
          applyCpuDither,
          changedMask
        )
      );
    }

    const rgbaCopy =
      rgba.byteOffset === 0 && rgba.byteLength === rgba.buffer.byteLength
        ? (rgba.buffer as ArrayBuffer)
        : new Uint8Array(rgba).buffer;

    let maskCopy: ArrayBuffer | null = null;
    const transfer: Transferable[] = [rgbaCopy];
    if (changedMask) {
      maskCopy =
        changedMask.byteOffset === 0 &&
        changedMask.byteLength === changedMask.buffer.byteLength
          ? (changedMask.buffer as ArrayBuffer)
          : new Uint8Array(changedMask).buffer;
      transfer.push(maskCopy);
    }

    return new Promise<QuantizedFrameResult>((resolve, reject) => {
      const task: PendingTask = {
        req: {
          id: this.nextTaskId++,
          rgbaBuffer: rgbaCopy,
          changedMaskBuffer: maskCopy,
          width,
          height,
          maxColors,
          applyCpuDither,
        },
        transfer,
        resolve,
        reject,
      };

      const idleSlot = this.slots.find((s) => !s.busy);
      if (idleSlot) {
        this.dispatch(idleSlot, task);
      } else {
        this.queue.push(task);
      }
    });
  }

  private dispatch(slot: WorkerSlot, task: PendingTask): void {
    slot.busy = true;
    slot.currentTask = task;
    slot.worker.postMessage(task.req, task.transfer);
  }

  private onWorkerMessage(slot: WorkerSlot, res: QuantizeWorkerResponse): void {
    const task = slot.currentTask;
    slot.busy = false;
    slot.currentTask = null;

    if (task) {
      if (res.error) {
        task.reject(new Error(res.error));
      } else {
        task.resolve({
          indexed: new Uint8Array(res.indexedBuffer),
          palette: res.palette,
          transparent: res.transparent,
          transparentIndex: res.transparentIndex,
        });
      }
    }

    if (!this.disposed && this.queue.length > 0) {
      const next = this.queue.shift()!;
      this.dispatch(slot, next);
    }
  }

  private onWorkerError(slot: WorkerSlot, err: Error): void {
    const task = slot.currentTask;
    slot.busy = false;
    slot.currentTask = null;

    // Retire the crashed worker so future tasks never dispatch onto a dead slot
    slot.worker.onmessage = null;
    slot.worker.onerror = null;
    try {
      slot.worker.terminate();
    } catch {
      // Ignore already-terminated worker
    }
    const idx = this.slots.indexOf(slot);
    if (idx >= 0) {
      this.slots.splice(idx, 1);
    }

    if (task) task.reject(err);

    // Drain any queued work onto surviving slots or inline fallback
    if (!this.disposed && this.queue.length > 0) {
      while (this.queue.length > 0) {
        const idleSlot = this.slots.find((s) => !s.busy);
        if (idleSlot) {
          this.dispatch(idleSlot, this.queue.shift()!);
        } else if (this.slots.length === 0) {
          const next = this.queue.shift()!;
          try {
            const result = quantizeAndIndexFrame(
              new Uint8Array(next.req.rgbaBuffer),
              next.req.width,
              next.req.height,
              next.req.maxColors,
              next.req.applyCpuDither,
              next.req.changedMaskBuffer
                ? new Uint8Array(next.req.changedMaskBuffer)
                : null
            );
            next.resolve(result);
          } catch (fallbackErr) {
            next.reject(
              fallbackErr instanceof Error ? fallbackErr : new Error('Frame quantization failed')
            );
          }
        } else {
          break;
        }
      }
    }
  }

  dispose(): void {
    this.disposed = true;
    while (this.queue.length > 0) {
      const task = this.queue.shift()!;
      task.reject(new Error('Worker pool disposed'));
    }
    for (const slot of this.slots) {
      if (slot.currentTask) {
        slot.currentTask.reject(new Error('Worker pool disposed'));
        slot.currentTask = null;
      }
      slot.worker.onmessage = null;
      slot.worker.onerror = null;
      slot.worker.terminate();
    }
    this.slots.length = 0;
  }
}
