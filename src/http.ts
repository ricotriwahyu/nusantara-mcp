export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface HttpClientOptions {
  fetch?: FetchLike;
  timeoutMs?: number;
  userAgent?: string;
  now?: () => number;
}

export class HttpError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly url?: string,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

interface CacheEntry {
  expires: number;
  value: unknown;
}

/**
 * Tiny JSON client with a per-URL TTL cache, request timeout and in-flight
 * de-duplication. Public Indonesian APIs are rate-limited and sometimes slow,
 * so every response is cached and repeated calls are cheap.
 */
export class HttpClient {
  private readonly fetchImpl: FetchLike;
  private readonly timeoutMs: number;
  private readonly userAgent: string;
  private readonly now: () => number;
  private readonly cache = new Map<string, CacheEntry>();
  private readonly inflight = new Map<string, Promise<unknown>>();

  constructor(options: HttpClientOptions = {}) {
    this.fetchImpl = options.fetch ?? ((input, init) => fetch(input, init));
    this.timeoutMs = options.timeoutMs ?? 10_000;
    this.userAgent = options.userAgent ?? 'nusantara-mcp (+https://github.com/ricotriwahyu/nusantara-mcp)';
    this.now = options.now ?? Date.now;
  }

  async getJson<T>(url: string, ttlMs: number): Promise<T> {
    const cached = this.cache.get(url);
    if (cached && cached.expires > this.now()) return cached.value as T;

    const pending = this.inflight.get(url);
    if (pending) return pending as Promise<T>;

    const request = this.request<T>(url)
      .then((value) => {
        this.cache.set(url, { value, expires: this.now() + ttlMs });
        return value;
      })
      .finally(() => this.inflight.delete(url));

    this.inflight.set(url, request);
    return request;
  }

  clearCache(): void {
    this.cache.clear();
  }

  private async request<T>(url: string): Promise<T> {
    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        headers: { Accept: 'application/json', 'User-Agent': this.userAgent },
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      const reason = error instanceof Error && error.name === 'TimeoutError'
        ? `timed out after ${this.timeoutMs} ms`
        : (error as Error).message;
      throw new HttpError(`Request to ${new URL(url).host} failed: ${reason}`, undefined, url);
    }

    if (response.status === 404) {
      throw new HttpError('Not found', 404, url);
    }
    if (!response.ok) {
      throw new HttpError(`${new URL(url).host} responded with HTTP ${response.status}`, response.status, url);
    }

    try {
      return (await response.json()) as T;
    } catch {
      throw new HttpError(`${new URL(url).host} returned invalid JSON`, response.status, url);
    }
  }
}
