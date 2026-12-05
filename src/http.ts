// Polite HTTP: identifying User-Agent (no personal data), one request at a time, retries with back-off.
export const USER_AGENT = "realism-pipeline/0.1 (+https://github.com/thomasronnerfalt-spec/realism-pipeline)";
let last = 0;

export async function getJson<T>(url: string, init: RequestInit = {}, opts: { minGapMs?: number; tries?: number; timeoutMs?: number } = {}): Promise<T> {
  const gap = opts.minGapMs ?? 300, tries = opts.tries ?? 5;
  let err: unknown;
  for (let k = 0; k < tries; k++) {
    const wait = last + gap - Date.now();
    if (wait > 0) await sleep(wait);
    last = Date.now();
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(opts.timeoutMs ?? 120_000), ...init, headers: { "user-agent": USER_AGENT, accept: "application/json", ...(init.headers ?? {}) } });
      if (r.status === 429 || r.status >= 500) throw new Error(`HTTP ${r.status}`);
      if (!r.ok) throw new Error(`HTTP ${r.status} for ${url}`);
      return JSON.parse(await r.text()) as T;
    } catch (e) {
      err = e;
      await sleep(1500 * 2 ** k);
    }
  }
  throw new Error(`giving up on ${url}: ${(err as Error)?.message}`);
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
