import type { EnginePort, EngineReplyCallback } from '../app/controller';
import { runSlicedFallback } from '../engine/fallback';
import EngineWorker from './engine.worker.ts?worker&inline';
import {
  ENGINE_VERSION,
  PROTOCOL_VERSION,
  type EngineReply,
  type EngineRequest,
  type WorkerOutgoingMessage,
} from './protocol';

const FALLBACK_DEADLINE_MS = 1600;

export class WorkerEngineClient implements EnginePort {
  private worker: Worker | null = null;
  private listener: EngineReplyCallback | null = null;
  private activeReq: EngineRequest | null = null;
  private deadlineTimer: ReturnType<typeof setTimeout> | null = null;
  private retried = false;
  private degraded = false;

  public constructor() {
    this.spawnWorker();
  }

  public onReply(cb: EngineReplyCallback): void {
    this.listener = cb;
  }

  private spawnWorker(): void {
    this.terminateWorker();
    try {
      const w = new EngineWorker();
      w.onmessage = (ev: MessageEvent<WorkerOutgoingMessage>) => this.handleMessage(ev.data);
      w.onerror = () => this.handleWorkerFault();
      w.onmessageerror = () => this.handleWorkerFault();
      this.worker = w;
    } catch {
      this.degraded = true;
    }
  }

  private terminateWorker(): void {
    if (this.worker !== null) {
      this.worker.terminate();
      this.worker = null;
    }
  }

  private clearDeadline(): void {
    if (this.deadlineTimer !== null) {
      clearTimeout(this.deadlineTimer);
      this.deadlineTimer = null;
    }
  }

  private handleMessage(msg: WorkerOutgoingMessage): void {
    if ('type' in msg) {
      if (msg.protocol !== PROTOCOL_VERSION || msg.engineVersion !== ENGINE_VERSION) {
        this.handleWorkerFault();
      }
      return;
    }
    if (this.activeReq === null || msg.requestId !== this.activeReq.requestId) return;
    this.clearDeadline();
    this.activeReq = null;
    this.retried = false;
    this.listener?.(msg);
  }

  private handleWorkerFault(): void {
    const req = this.activeReq;
    this.clearDeadline();
    if (req === null) return;
    if (!this.retried) {
      this.retried = true;
      this.spawnWorker();
      if (this.worker !== null) {
        this.dispatchToWorker(req);
        return;
      }
    }
    this.degraded = true;
    void this.triggerFallback(req);
  }

  private async triggerFallback(req: EngineRequest): Promise<void> {
    this.terminateWorker();
    const proposal = await runSlicedFallback(req);
    if (this.activeReq === null || this.activeReq.requestId !== req.requestId) return;
    this.activeReq = null;
    const reply: EngineReply =
      proposal !== null
        ? { ...req, status: 'ok', proposal, depth: 0, elapsedMs: FALLBACK_DEADLINE_MS }
        : { ...req, status: 'failed', error: 'ENGINE_ERROR' };
    this.listener?.(reply);
  }

  private dispatchToWorker(req: EngineRequest): void {
    this.clearDeadline();
    this.deadlineTimer = setTimeout(() => {
      if (this.activeReq?.requestId === req.requestId) {
        void this.triggerFallback(req);
      }
    }, FALLBACK_DEADLINE_MS);
    this.worker?.postMessage(req);
  }

  public submit(req: EngineRequest): void {
    this.activeReq = req;
    this.retried = false;
    if (this.degraded || this.worker === null) {
      void this.triggerFallback(req);
      return;
    }
    this.dispatchToWorker(req);
  }

  public cancel(): void {
    this.clearDeadline();
    if (this.activeReq !== null) {
      this.activeReq = null;
      this.spawnWorker();
    }
  }

  public retry(): void {
    this.degraded = false;
    this.retried = false;
    this.spawnWorker();
  }

  public dispose(): void {
    this.clearDeadline();
    this.activeReq = null;
    this.listener = null;
    this.terminateWorker();
  }
}
