/**
 * Feature detection only (no user-agent sniffing). Hardware capabilities such as real pressure
 * or tilt can only be known from observed events, see `CapabilityRecorder`.
 */
export type InputApiSupport = {
  pointerEvents: boolean;
  coalescedEvents: boolean;
  predictedEvents: boolean;
  touchEvents: boolean;
  /** `Touch.touchType` exists (WebKit) — used to spot stylus touches. */
  touchType: boolean;
};

export function detectInputApis(): InputApiSupport {
  const PE = (globalThis as { PointerEvent?: { prototype: object } }).PointerEvent;
  const T = (globalThis as { Touch?: { prototype: object } }).Touch;
  return {
    pointerEvents: typeof PE === 'function',
    coalescedEvents: !!PE && 'getCoalescedEvents' in PE.prototype,
    predictedEvents: !!PE && 'getPredictedEvents' in PE.prototype,
    touchEvents: typeof (globalThis as { TouchEvent?: unknown }).TouchEvent === 'function',
    touchType: !!T && 'touchType' in T.prototype,
  };
}

export type ObservedCapabilities = {
  pointerTypes: string[];
  penPressureMin: number | null;
  penPressureMax: number | null;
  pressureMeaningful: boolean;
  tiltSeen: boolean;
  coalescedSeen: boolean;
  maxCoalescedPerEvent: number;
  /** Estimated input samples per second during pen/touch/mouse moves (incl. coalesced). */
  sampleRateHz: number | null;
};

/** Accumulates what the device actually reports. Feed it raw PointerEvents. */
export class CapabilityRecorder {
  private types = new Set<string>();
  private pMin = Infinity;
  private pMax = -Infinity;
  private nonHalf = false;
  private tilt = false;
  private coalesced = false;
  private maxCoalesced = 0;
  private samples = 0;
  private activeMs = 0;
  private lastTime: number | null = null;

  record(e: PointerEvent): void {
    this.types.add(e.pointerType || 'unknown');
    if (e.type === 'pointerdown') this.lastTime = e.timeStamp;
    if (e.type === 'pointerup' || e.type === 'pointercancel') this.lastTime = null;
    const list = typeof e.getCoalescedEvents === 'function' ? safeCoalesced(e) : [];
    if (list.length) {
      this.coalesced = true;
      this.maxCoalesced = Math.max(this.maxCoalesced, list.length);
    }
    const all = list.length ? list : [e];
    for (const s of all) {
      if (e.pointerType === 'pen' && e.buttons !== 0 && s.pressure > 0) {
        this.pMin = Math.min(this.pMin, s.pressure);
        this.pMax = Math.max(this.pMax, s.pressure);
        if (Math.abs(s.pressure - 0.5) > 1e-6) this.nonHalf = true;
      }
      if ((s.tiltX ?? 0) !== 0 || (s.tiltY ?? 0) !== 0) this.tilt = true;
    }
    if (e.type === 'pointermove' && e.buttons !== 0 && this.lastTime !== null) {
      const dt = e.timeStamp - this.lastTime;
      if (dt > 0 && dt < 200) {
        this.activeMs += dt;
        this.samples += all.length;
      }
      this.lastTime = e.timeStamp;
    }
  }

  snapshot(): ObservedCapabilities {
    return {
      pointerTypes: [...this.types],
      penPressureMin: Number.isFinite(this.pMin) ? this.pMin : null,
      penPressureMax: Number.isFinite(this.pMax) ? this.pMax : null,
      pressureMeaningful: this.nonHalf && this.pMax > this.pMin,
      tiltSeen: this.tilt,
      coalescedSeen: this.coalesced,
      maxCoalescedPerEvent: this.maxCoalesced,
      sampleRateHz: this.activeMs > 100 ? Math.round((this.samples / this.activeMs) * 1000) : null,
    };
  }
}

export function safeCoalesced(e: PointerEvent): PointerEvent[] {
  try {
    return e.getCoalescedEvents?.() ?? [];
  } catch {
    return [];
  }
}

export function safePredicted(e: PointerEvent): PointerEvent[] {
  try {
    return (e as PointerEvent & { getPredictedEvents?: () => PointerEvent[] }).getPredictedEvents?.() ?? [];
  } catch {
    return [];
  }
}
