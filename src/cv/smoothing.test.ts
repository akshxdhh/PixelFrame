import { describe, expect, it } from 'vitest';
import { OneEuroFilter, RectSmoother } from './smoothing';

describe('OneEuroFilter & RectSmoother', () => {
  it('dampens high-frequency jitter while converging toward steady targets', () => {
    const filter = new OneEuroFilter(1.2, 0.05, 1.0);
    const samples = [0.5, 0.52, 0.48, 0.51, 0.49, 0.5];
    let last = 0;

    samples.forEach((value, idx) => {
      last = filter.filter(value, idx * 33);
    });

    expect(last).toBeGreaterThan(0.48);
    expect(last).toBeLessThan(0.52);
  });

  it('smooths normalized rectangle transitions within [0..1] bounds', () => {
    const smoother = new RectSmoother();
    const first = smoother.smooth({ x: 0.2, y: 0.2, width: 0.4, height: 0.5 }, 0);
    const second = smoother.smooth({ x: 0.3, y: 0.25, width: 0.45, height: 0.55 }, 33);

    expect(first).toEqual({ x: 0.2, y: 0.2, width: 0.4, height: 0.5 });
    expect(second.x).toBeGreaterThan(0.2);
    expect(second.x).toBeLessThan(0.3);
    expect(second.width).toBeGreaterThan(0.4);
    expect(second.width).toBeLessThan(0.45);
  });
});
