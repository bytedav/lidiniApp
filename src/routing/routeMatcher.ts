export type RouteParams = Record<string, string>;

export interface RouteDefinition<T> {
  id: string;
  pattern: string;
  priority?: number;
  parse: (params: RouteParams, rawPath: string, query?: URLSearchParams) => T | null;
}

interface CompiledSegment {
  kind: 'static' | 'param' | 'wildcard';
  raw: string;
  key: string;
}

interface CompiledRoute<T> {
  def: RouteDefinition<T>;
  segments: CompiledSegment[];
  score: number;
  order: number;
}

function safeDecodeSegment(seg: string): string {
  try {
    return decodeURIComponent(seg);
  } catch {
    return seg;
  }
}

export function splitNormalizedSegments(pathname: string): string[] {
  const trimmed = String(pathname || '').trim();
  if (!trimmed || trimmed === '/') return [];
  return trimmed.split('/').filter(Boolean);
}

export function compileRoutePattern(pattern: string): {
  segments: CompiledSegment[];
  score: number;
} {
  const rawSegs = splitNormalizedSegments(pattern);
  const segments: CompiledSegment[] = [];
  let score = 0;

  for (let i = 0; i < rawSegs.length; i++) {
    const raw = rawSegs[i];
    if (raw.startsWith('*') && raw.length > 1) {
      segments.push({ kind: 'wildcard', raw, key: raw.slice(1) });
      score += 1;
    } else if (raw.startsWith(':') && raw.length > 1) {
      segments.push({ kind: 'param', raw, key: raw.slice(1) });
      score += 10;
    } else {
      segments.push({ kind: 'static', raw: raw.toLowerCase(), key: raw.toLowerCase() });
      score += 100;
    }
  }

  return { segments, score };
}

export class PatternRouter<T> {
  private readonly compiled: CompiledRoute<T>[];

  constructor(definitions: RouteDefinition<T>[]) {
    this.compiled = definitions
      .map((def, index) => {
        const { segments, score } = compileRoutePattern(def.pattern);
        return {
          def,
          segments,
          score: (def.priority ?? 0) * 10000 + score,
          order: index,
        };
      })
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return a.order - b.order;
      });
  }

  match(pathname: string, query?: URLSearchParams): { id: string; state: T; params: RouteParams } | null {
    const rawSegs = splitNormalizedSegments(pathname);

    for (const entry of this.compiled) {
      const { segments, def } = entry;
      const hasWildcard = segments.length > 0 && segments[segments.length - 1].kind === 'wildcard';
      if (!hasWildcard && rawSegs.length !== segments.length) {
        continue;
      }
      if (hasWildcard && rawSegs.length < segments.length - 1) {
        continue;
      }

      const params: RouteParams = {};
      let matched = true;

      for (let i = 0; i < segments.length; i++) {
        const expected = segments[i];
        if (expected.kind === 'wildcard') {
          params[expected.key] = rawSegs.slice(i).map(safeDecodeSegment).join('/');
          break;
        }
        const actual = rawSegs[i];
        if (actual === undefined) {
          matched = false;
          break;
        }
        if (expected.kind === 'static') {
          if (actual.toLowerCase() !== expected.raw) {
            matched = false;
            break;
          }
        } else {
          const decoded = safeDecodeSegment(actual).trim();
          if (!decoded) {
            matched = false;
            break;
          }
          params[expected.key] = decoded;
        }
      }

      if (!matched) continue;

      const parsed = def.parse(params, pathname, query);
      if (parsed !== null) {
        return { id: def.id, state: parsed, params };
      }
    }

    return null;
  }
}

export function buildPatternPath(
  pattern: string,
  params: Record<string, string | number | null | undefined> = {},
  query?: Record<string, string | number | boolean | null | undefined>
): string {
  const segs = splitNormalizedSegments(pattern);
  const built: string[] = [];

  for (const seg of segs) {
    if (seg.startsWith('*') && seg.length > 1) {
      const key = seg.slice(1);
      const raw = String(params[key] ?? '').trim();
      if (raw) {
        for (const sub of raw.split('/').filter(Boolean)) {
          built.push(encodeURIComponent(sub));
        }
      }
      continue;
    }
    if (seg.startsWith(':') && seg.length > 1) {
      const key = seg.slice(1);
      const val = params[key];
      if (val === undefined || val === null || String(val).trim() === '') {
        throw new Error(`Missing required route parameter "${key}" for pattern "${pattern}"`);
      }
      built.push(encodeURIComponent(String(val).trim()));
      continue;
    }
    built.push(seg);
  }

  const basePath = `/${built.join('/')}`;
  if (!query) return basePath;

  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v === undefined || v === null || v === '') continue;
    sp.set(k, String(v));
  }
  const qs = sp.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}
