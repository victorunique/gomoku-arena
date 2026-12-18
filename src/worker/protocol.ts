import type { Level, LivePhase, RecordV1, Seat } from '../domain/types';
import { ENGINE_VERSION, type EngineProposal, type HintReason } from '../engine/types';

export const PROTOCOL_VERSION = 1 as const;
export { ENGINE_VERSION, type HintReason };

export type JobKind = 'OPENING' | 'MOVE' | 'HINT';
export type Proposal = EngineProposal;

export type Stamp = {
  readonly protocol: typeof PROTOCOL_VERSION;
  readonly gameId: string;
  readonly revision: number;
  readonly requestId: string;
  readonly epoch: number;
  readonly phase: LivePhase;
  readonly actor: Seat;
  readonly kind: JobKind;
};

export type EngineRequest = Stamp & {
  readonly record: RecordV1;
  readonly level: Level;
  readonly budgetMs: number;
  readonly plan?: readonly number[];
};

export type EngineReply = Stamp &
  (
    | { readonly status: 'ok'; readonly proposal: Proposal; readonly depth: number; readonly elapsedMs: number }
    | { readonly status: 'failed'; readonly error: 'BAD_INPUT' | 'NO_MOVE' | 'ENGINE_ERROR' }
  );

export type WorkerReadyMessage = {
  readonly type: 'READY';
  readonly protocol: typeof PROTOCOL_VERSION;
  readonly engineVersion: string;
};

export type WorkerOutgoingMessage = WorkerReadyMessage | EngineReply;

export function isMatchingStamp(req: Stamp, reply: Stamp): boolean {
  return (
    reply.protocol === PROTOCOL_VERSION &&
    reply.gameId === req.gameId &&
    reply.revision === req.revision &&
    reply.requestId === req.requestId &&
    reply.epoch === req.epoch &&
    reply.phase === req.phase &&
    reply.actor === req.actor &&
    reply.kind === req.kind
  );
}
