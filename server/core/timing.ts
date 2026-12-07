import type express from 'express';

export function getSlowTimingThresholdMs(): number {
  const raw = Number(process.env.SLOW_TIMING_THRESHOLD_MS || 200);
  return Number.isFinite(raw) ? Math.max(1, raw) : 200;
}

export const SLOW_TIMING_THRESHOLD_MS = getSlowTimingThresholdMs();

export interface RecordedStepTiming {
  step: string;
  ms: number;
}

export class StepTimer {
  private readonly label: string;
  private readonly thresholdMs: number;
  private readonly startedAt: number;
  private readonly steps: RecordedStepTiming[] = [];

  constructor(label: string, thresholdMs = getSlowTimingThresholdMs()) {
    this.label = label;
    this.thresholdMs = thresholdMs;
    this.startedAt = performance.now();
  }

  record(step: string, durationMs: number): void {
    this.steps.push({ step, ms: Number(durationMs.toFixed(1)) });
  }

  async measure<T>(step: string, fn: () => Promise<T>): Promise<T> {
    const t0 = performance.now();
    try {
      return await fn();
    } finally {
      this.record(step, performance.now() - t0);
    }
  }

  measureSync<T>(step: string, fn: () => T): T {
    const t0 = performance.now();
    try {
      return fn();
    } finally {
      this.record(step, performance.now() - t0);
    }
  }

  getSummary(): {
    label: string;
    totalMs: number;
    steps: RecordedStepTiming[];
  } {
    return {
      label: this.label,
      totalMs: Number((performance.now() - this.startedAt).toFixed(1)),
      steps: [...this.steps],
    };
  }

  finish(extra?: Record<string, unknown>): {
    label: string;
    totalMs: number;
    steps: RecordedStepTiming[];
  } {
    const summary = this.getSummary();
    const hasSlowStep = summary.steps.some((s) => s.ms > this.thresholdMs);
    if (summary.totalMs > this.thresholdMs || hasSlowStep) {
      const stepsFmt =
        summary.steps.length > 0
          ? summary.steps.map((s) => `${s.step}=${s.ms}ms`).join(', ')
          : 'no-substeps';
      const extraFmt =
        extra && Object.keys(extra).length > 0 ? ` | ${JSON.stringify(extra)}` : '';
      console.warn(
        `[SLOW TIMING] ${summary.label} total=${summary.totalMs}ms | ${stepsFmt}${extraFmt}`
      );
    }
    return summary;
  }
}

export async function measureDb<T>(
  label: string,
  fn: () => Promise<T>,
  thresholdMs = getSlowTimingThresholdMs()
): Promise<T> {
  const t0 = performance.now();
  try {
    return await fn();
  } finally {
    const elapsed = Number((performance.now() - t0).toFixed(1));
    if (elapsed > thresholdMs) {
      console.warn(`[SLOW QUERY] ${label} ${elapsed}ms`);
    }
  }
}

export interface ServerTimingSpan {
  name: string;
  dur: number;
  desc?: string;
}

const responseTimingSpans = new WeakMap<express.Response, ServerTimingSpan[]>();

export function addResponseTiming(
  res: express.Response,
  name: string,
  durationMs: number,
  desc?: string
): void {
  const list = responseTimingSpans.get(res);
  if (!list) return;
  const cleanName = name.replace(/[^a-zA-Z0-9_.-]/g, '') || 'step';
  const cleanDur = Number(Math.max(0, durationMs).toFixed(1));
  list.push({ name: cleanName, dur: cleanDur, ...(desc ? { desc } : {}) });
}

export function createRouteTimingMiddleware(
  thresholdMs?: number
): express.RequestHandler {
  return (req, res, next) => {
    // SSE streams remain open long-term and must not be timed as slow HTTP requests
    if (
      req.path === '/api/chatbot/events' ||
      req.path === '/chatbot/events' ||
      req.originalUrl?.startsWith('/api/chatbot/events')
    ) {
      return next();
    }

    const effectiveThreshold = thresholdMs ?? getSlowTimingThresholdMs();
    const t0 = performance.now();
    const spans: ServerTimingSpan[] = [];
    responseTimingSpans.set(res, spans);
    (res.locals as any).addServerTiming = (name: string, durationMs: number, desc?: string) => {
      addResponseTiming(res, name, durationMs, desc);
    };

    const origWriteHead = res.writeHead.bind(res);
    res.writeHead = ((...args: any[]) => {
      if (!res.headersSent) {
        try {
          const totalMs = Number((performance.now() - t0).toFixed(1));
          const entries = spans.map((s) =>
            s.desc
              ? `${s.name};dur=${s.dur};desc="${s.desc.replace(/"/g, '')}"`
              : `${s.name};dur=${s.dur}`
          );
          entries.push(`total;dur=${totalMs}`);
          const existing = String(res.getHeader('Server-Timing') || '').trim();
          res.setHeader('Server-Timing', existing ? `${existing}, ${entries.join(', ')}` : entries.join(', '));
        } catch {}
      }
      return (origWriteHead as any)(...args);
    }) as any;

    res.on('finish', () => {
      const elapsed = Number((performance.now() - t0).toFixed(1));
      if (elapsed > effectiveThreshold) {
        const pathOnly = req.originalUrl?.split('?')[0] || req.path || req.url;
        console.warn(
          `[SLOW ROUTE] ${req.method} ${pathOnly} -> ${res.statusCode} (${elapsed}ms)`
        );
      }
    });
    next();
  };
}

