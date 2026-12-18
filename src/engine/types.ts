import type { Level, LivePhase, RecordV1, Seat, Stone } from '../domain/types';

export const ENGINE_VERSION = 'ga-1.0.0';

export type HintReason = 'WIN' | 'BLOCK' | 'BUILD';

export type EngineProposal =
  | { readonly type: 'PLACE'; readonly at: number; readonly stone: Stone }
  | { readonly type: 'CHOOSE_COLOUR'; readonly stone: Stone }
  | { readonly type: 'ADD_TWO'; readonly plan: readonly [number, number] }
  | { readonly type: 'HINT'; readonly at: number; readonly reason: HintReason };

export type FallbackInput = {
  readonly kind: 'OPENING' | 'MOVE' | 'HINT';
  readonly record: RecordV1;
  readonly level: Level;
  readonly phase: LivePhase;
  readonly actor: Seat;
};
