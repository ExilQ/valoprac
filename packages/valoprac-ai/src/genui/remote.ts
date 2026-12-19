import type { GroundedFacts } from '../llm/facts.ts';

/** Optional model that rewrites a template layout. Null keeps the template. */
export interface Designer {
  design(facts: GroundedFacts, draftProgram: string): Promise<string | null>;
}

export interface RemoteDesignerOptions {
  /** Same-origin endpoint served by the Worker, e.g. "/api/ai/coach/ui". */
  endpoint: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/**
 * Browser client for the Worker's layout route. Like the narrator, any failure
 * resolves to null and the template layout is shown; the caller checks the
 * returned program again (guardProgram) before using it.
 */
export class RemoteDesigner implements Designer {
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly options: RemoteDesignerOptions) {
    this.timeoutMs = options.timeoutMs ?? 15_000;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  }

  async design(facts: GroundedFacts, draftProgram: string): Promise<string | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await this.fetchImpl(this.options.endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ facts, program: draftProgram }),
        signal: controller.signal,
      });
      if (!response.ok) return null;
      const data = (await response.json()) as { program?: unknown };
      return typeof data.program === 'string' && data.program.trim() ? data.program : null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
}
