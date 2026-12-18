import { replayRecord } from '../domain/replay';
import { chooseMove, computeHint } from '../engine/search';
import { decideOpening } from '../engine/swap2';
import {
  ENGINE_VERSION,
  PROTOCOL_VERSION,
  type EngineReply,
  type EngineRequest,
  type Stamp,
  type WorkerReadyMessage,
} from './protocol';

function buildFailure(req: EngineRequest, error: 'BAD_INPUT' | 'NO_MOVE' | 'ENGINE_ERROR'): EngineReply {
  return {
    protocol: PROTOCOL_VERSION,
    gameId: req.gameId,
    revision: req.revision,
    requestId: req.requestId,
    epoch: req.epoch,
    phase: req.phase,
    actor: req.actor,
    kind: req.kind,
    status: 'failed',
    error,
  };
}

function extractStamp(req: EngineRequest): Stamp {
  return {
    protocol: PROTOCOL_VERSION,
    gameId: req.gameId,
    revision: req.revision,
    requestId: req.requestId,
    epoch: req.epoch,
    phase: req.phase,
    actor: req.actor,
    kind: req.kind,
  } as const;
}

function handleRequest(req: EngineRequest): EngineReply {
  const start = performance.now();
  const replayed = replayRecord(req.record);
  if (!replayed.ok || replayed.position.turn.phase === 'END' || replayed.position.turn.phase !== req.phase) {
    return buildFailure(req, 'BAD_INPUT');
  }
  const { position } = replayed;
  const { turn } = position;
  const stamp = extractStamp(req);

  if (req.kind === 'OPENING') {
    const proposal = decideOpening(req.record, position, req.level, req.budgetMs, req.plan);
    return { ...stamp, status: 'ok', proposal, depth: 1, elapsedMs: performance.now() - start };
  }
  if (req.kind === 'HINT' && turn.phase === 'S5') {
    const hint = computeHint(position.board, turn.stone, req.budgetMs, req.record.seed);
    return { ...stamp, status: 'ok', proposal: { type: 'HINT', at: hint.at, reason: hint.reason }, depth: hint.depth, elapsedMs: performance.now() - start };
  }
  if (req.kind === 'MOVE' && turn.phase === 'S5') {
    const res = chooseMove(position.board, turn.stone, req.level, req.budgetMs, req.record.seed);
    return { ...stamp, status: 'ok', proposal: { type: 'PLACE', at: res.at, stone: turn.stone }, depth: res.depth, elapsedMs: performance.now() - start };
  }
  return buildFailure(req, 'BAD_INPUT');
}

const ready: WorkerReadyMessage = {
  type: 'READY',
  protocol: PROTOCOL_VERSION,
  engineVersion: ENGINE_VERSION,
};

self.onmessage = (event: MessageEvent<EngineRequest>): void => {
  const req = event.data;
  try {
    self.postMessage(handleRequest(req));
  } catch {
    self.postMessage(buildFailure(req, 'ENGINE_ERROR'));
  }
};

self.postMessage(ready);
