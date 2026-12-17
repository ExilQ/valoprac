import type { GroundedFacts } from './facts.ts';

export interface Narrator {
  /** Returns rewritten text, or null to keep the deterministic draft. */
  narrate(facts: GroundedFacts): Promise<string | null>;
}

export interface RemoteNarratorOptions {
  /** Same-origin endpoint served by the Worker, e.g. "/api/ai/coach". */
  endpoint: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/**
 * Browser client for the optional Claude-backed narration Worker. Any failure
 * (network, timeout, refusal, non-200) resolves to null so the caller falls
 * back to the template answer; the AI never blocks on the network.
 */
export class RemoteNarrator implements Narrator {
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly options: RemoteNarratorOptions) {
    this.timeoutMs = options.timeoutMs ?? 12_000;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  }

  async narrate(facts: GroundedFacts): Promise<string | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await this.fetchImpl(this.options.endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(facts),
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
