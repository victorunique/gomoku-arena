import { describe, expect, it } from 'vitest';
import { computeLayoutMode, computeZoomScale, hitIndex } from '../../../src/ui/board-geometry';

describe('board geometry hit testing and responsive layout calculation', () => {
  it('maps SVG viewBox coordinates to logical indices with lower-index tie-breaking', () => {
    expect(hitIndex(0.5, 14.5)).toBe(0); // A1
    expect(hitIndex(7.5, 7.5)).toBe(112); // H8
    expect(hitIndex(14.5, 0.5)).toBe(224); // O15
    expect(hitIndex(1, 14)).toBe(0); // exact boundary between A1,A2,B1,B2 -> A1 (0)
    expect(hitIndex(-0.01, 7.5)).toBeNull();
    expect(hitIndex(15.01, 7.5)).toBeNull();
    expect(hitIndex(Number.NaN, 7.5)).toBeNull();
  });

  it('computes responsive layout modes across all TDD §10.1 breakpoints', () => {
    expect(computeLayoutMode(1280, 856)).toBe('desktop');
    expect(computeLayoutMode(960, 600)).toBe('desktop');
    expect(computeLayoutMode(959, 600)).toBe('tablet-two-col');
    expect(computeLayoutMode(716, 600)).toBe('tablet-two-col');
    expect(computeLayoutMode(715, 600)).toBe('tablet-single');
    expect(computeLayoutMode(600, 900)).toBe('tablet-single');
    expect(computeLayoutMode(667, 375)).toBe('compact-landscape');
    expect(computeLayoutMode(484, 375)).toBe('compact-landscape');
    expect(computeLayoutMode(483, 375)).toBe('mobile');
    expect(computeLayoutMode(390, 844)).toBe('mobile');
    expect(computeLayoutMode(320, 568)).toBe('mobile');
  });

  it('guarantees zoomed cell target size >= 32 CSS px even on 320px screens', () => {
    const scale320 = computeZoomScale(296);
    expect(scale320 * (296 / 15)).toBeGreaterThanOrEqual(32);
    const scale390 = computeZoomScale(358);
    expect(scale390).toBeGreaterThanOrEqual(1.6);
  });
});
