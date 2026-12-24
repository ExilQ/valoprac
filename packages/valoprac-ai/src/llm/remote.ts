import type { GroundedFacts } from './facts.ts';

/**
 * Optional model that rewrites an answer VALOPRAC already has: the card
 * (OpenUI Lang) when one is passed, the draft text otherwise. Null keeps the
 * template. One answer never costs more than one call.
 */
export interface Writer {
  write(facts: GroundedFacts, card?: string): Promise<string | null>;
}

export interface RemoteWriterOptions {
  /** Same-origin endpoint served by the Worker, e.g. "/api/ai/coach". */
  endpoint: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/**
 * Browser client for the optional Claude-backed Worker. Any failure (network,
 * timeout, refusal, non-200) resolves to null so the caller falls back to the
 * template answer; the caller also checks what comes back before showing it.
 */
export class RemoteWriter implements Writer {
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly options: RemoteWriterOptions) {
    this.timeoutMs = options.timeoutMs ?? 15_000;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  }

  async write(facts: GroundedFacts, card?: string): Promise<string | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await this.fetchImpl(this.options.endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(card === undefined ? { facts } : { facts, card }),
        signal: controller.signal,
      });
      if (!response.ok) return null;
      const data = (await response.json()) as { text?: unknown };
      return typeof data.text === 'string' && data.text.trim() ? data.text.trim() : null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
}
