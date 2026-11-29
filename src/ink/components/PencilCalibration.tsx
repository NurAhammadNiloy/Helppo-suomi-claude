/**
 * Pencil calibration page: a notebook-like test page with line, dot, pressure-ramp and zoom
 * exercises plus a live readout of what THIS device actually reports. Nothing here is a hardware
 * claim: values are synthetic/empty until someone writes on a real iPad.
 */
import { useEffect, useRef, useState } from 'react';
import type { InkPageSpec } from '@/contracts/ink';
import { NOTEBOOK_PAGE_HEIGHT, PAGE_WIDTH } from '@/contracts/ink';
import { CapabilityRecorder, detectInputApis, type ObservedCapabilities } from '../input/capabilities';
import { MAX_CANVAS_AREA, MAX_CANVAS_SIDE } from '../render/backing';
import { InkDocumentView, type InkDocumentHandle } from './InkDocumentView';
import { InkToolbar } from './InkToolbar';
import '../ink.css';

export const CALIBRATION_DOCUMENT_ID = 'calibration';
export const CALIBRATION_PAGE_ID = 'calibration:page-1';

function CalibrationContent() {
  const dots = [0, 1, 2, 3, 4, 5, 6, 7];
  return (
    <div className="ink-cal-page">
      <div className="ink-cal-label" style={{ top: 28 }}>
        Pencil test page — switch to Write, then follow each exercise. Your strokes stay on this page until you clear it.
      </div>
      <div className="ink-cal-label" style={{ top: 72 }}>1. Lines: draw slow and fast straight lines inside the box.</div>
      <div className="ink-cal-box" style={{ top: 96, height: 150 }} />
      <div className="ink-cal-label" style={{ top: 266 }}>2. Dots: tap once on each circle (like the dots of ä and ö).</div>
      {dots.map((i) => (
        <div key={i} className="ink-cal-target" style={{ left: 96 + i * 80, top: 320 }} />
      ))}
      <div className="ink-cal-label" style={{ top: 362 }}>3. Pressure: draw left → right, pressing lightly first and harder at the end.</div>
      <div className="ink-cal-ramp" style={{ top: 392 }} />
      <div className="ink-cal-box" style={{ top: 420, height: 110 }} />
      <div className="ink-cal-label" style={{ top: 552 }}>4. Writing: write “Minä opiskelen suomea.” on the lines.</div>
      {[600, 640, 680].map((y) => (
        <div key={y} style={{ position: 'absolute', left: 48, right: 48, top: y, borderTop: '1px solid #c9d3df' }} />
      ))}
      <div className="ink-cal-label" style={{ top: 712 }}>5. Zoom: zoom to 200% (+ or pinch), write “ä ö å” here, zoom back. Ink must stay in place.</div>
      <div className="ink-cal-box" style={{ top: 740, height: 230 }} />
    </div>
  );
}

const PAGES: InkPageSpec[] = [
  {
    inkPageId: CALIBRATION_PAGE_ID,
    width: PAGE_WIDTH,
    height: NOTEBOOK_PAGE_HEIGHT,
    templateVersion: 1,
    paper: 'none',
    renderContent: () => <CalibrationContent />,
    label: 'Pencil test page',
  },
];

function fmt(n: number | null, digits = 2): string {
  return n === null ? '—' : n.toFixed(digits);
}

export function PencilCalibration({ className }: { className?: string }) {
  const viewRef = useRef<InkDocumentHandle>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const recorder = useRef(new CapabilityRecorder());
  const [observed, setObserved] = useState<ObservedCapabilities>(() => recorder.current.snapshot());
  const [apis] = useState(detectInputApis);
  const [dpr, setDpr] = useState(() => (typeof window !== 'undefined' ? window.devicePixelRatio : 1));

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const onEvent = (e: Event) => {
      recorder.current.record(e as PointerEvent);
      if (!timer) {
        timer = setTimeout(() => {
          timer = null;
          setObserved(recorder.current.snapshot());
          setDpr(window.devicePixelRatio);
        }, 250); // throttled readout; never a React update per pointer move
      }
    };
    const types = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'];
    for (const t of types) el.addEventListener(t, onEvent, { capture: true, passive: true });
    return () => {
      for (const t of types) el.removeEventListener(t, onEvent, { capture: true });
      if (timer) clearTimeout(timer);
    };
  }, []);

  return (
    <div className={`ink-calibration${className ? ` ${className}` : ''}`}>
      <InkToolbar target={viewRef} />
      <div className="ink-calibration-body">
        <div ref={wrapRef} style={{ minHeight: 0, height: '100%' }}>
          <InkDocumentView ref={viewRef} documentId={CALIBRATION_DOCUMENT_ID} pages={PAGES} ariaLabel="Pencil test page" />
        </div>
        <aside className="ink-calibration-readout" aria-label="Detected input capabilities">
          <strong>What this device reports</strong>
          <p style={{ color: 'var(--text-muted, #5f5b53)', margin: '6px 0' }}>
            These values come only from events seen on this screen. They are empty until you write here with your Apple Pencil.
            Automated tests in development are synthetic and do not prove Pencil behaviour on a real iPad.
          </p>
          <dl>
            <dt>Pointer types seen</dt>
            <dd>{observed.pointerTypes.length ? observed.pointerTypes.join(', ') : 'none yet'}</dd>
            <dt>Pen pressure range</dt>
            <dd>
              {fmt(observed.penPressureMin)} – {fmt(observed.penPressureMax)}
            </dd>
            <dt>Pressure usable</dt>
            <dd>{observed.pointerTypes.includes('pen') ? (observed.pressureMeaningful ? 'yes (tapered pen)' : 'no (fixed-width fallback)') : 'not tested'}</dd>
            <dt>Tilt seen</dt>
            <dd>{observed.tiltSeen ? 'yes' : 'no'}</dd>
            <dt>Coalesced events</dt>
            <dd>
              {apis.coalescedEvents ? 'API present' : 'API missing'}
              {observed.coalescedSeen ? `, up to ${observed.maxCoalescedPerEvent} per event` : ''}
            </dd>
            <dt>Predicted events</dt>
            <dd>{apis.predictedEvents ? 'API present (preview only)' : 'API missing'}</dd>
            <dt>Stylus touch type</dt>
            <dd>{apis.touchType ? 'Touch.touchType present' : 'not exposed'}</dd>
            <dt>Sample rate</dt>
            <dd>{observed.sampleRateHz ? `≈ ${observed.sampleRateHz} samples/s` : '— (draw a long line)'}</dd>
            <dt>Device pixel ratio</dt>
            <dd>{dpr}</dd>
            <dt>Canvas clamp</dt>
            <dd>
              {MAX_CANVAS_SIDE}px side, {(MAX_CANVAS_AREA / 1e6).toFixed(1)} M px area
            </dd>
          </dl>
          <button type="button" className="ink-btn ink-btn--text" onClick={() => viewRef.current?.clearPage(CALIBRATION_PAGE_ID)}>
            Clear test page (undoable)
          </button>
          <button
            type="button"
            className="ink-btn ink-btn--text"
            onClick={() => {
              recorder.current = new CapabilityRecorder();
              setObserved(recorder.current.snapshot());
            }}
          >
            Reset readout
          </button>
        </aside>
      </div>
    </div>
  );
}
