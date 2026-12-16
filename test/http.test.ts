import { describe, expect, it } from 'vitest';
import { HttpClient, HttpError, type FetchLike } from '../src/http.js';

const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

describe('HttpClient', () => {
  it('caches responses until the TTL expires', async () => {
    let now = 0;
    let calls = 0;
    const fetch: FetchLike = async () => ok({ n: ++calls });
    const http = new HttpClient({ fetch, now: () => now });

    expect(await http.getJson('https://x.test/a', 1000)).toEqual({ n: 1 });
    now = 999;
    expect(await http.getJson('https://x.test/a', 1000)).toEqual({ n: 1 });
    now = 1001;
    expect(await http.getJson('https://x.test/a', 1000)).toEqual({ n: 2 });
  });

  it('de-duplicates concurrent requests for the same URL', async () => {
    let calls = 0;
    const fetch: FetchLike = async () => {
      calls++;
      await new Promise((r) => setTimeout(r, 10));
      return ok({ ok: true });
    };
    const http = new HttpClient({ fetch });
    await Promise.all([http.getJson('https://x.test/a', 1000), http.getJson('https://x.test/a', 1000)]);
    expect(calls).toBe(1);
  });

  it('does not cache failures', async () => {
    let fail = true;
    const fetch: FetchLike = async () => (fail ? new Response('boom', { status: 503 }) : ok({ ok: true }));
    const http = new HttpClient({ fetch });

    await expect(http.getJson('https://x.test/a', 1000)).rejects.toThrow('HTTP 503');
    fail = false;
    await expect(http.getJson('https://x.test/a', 1000)).resolves.toEqual({ ok: true });
  });

  it('reports 404 with a status code', async () => {
    const http = new HttpClient({ fetch: async () => new Response('', { status: 404 }) });
    const error = await http.getJson('https://x.test/a', 1000).catch((e) => e);
    expect(error).toBeInstanceOf(HttpError);
    expect(error.status).toBe(404);
  });

  it('times out slow requests', async () => {
    const fetch: FetchLike = (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal!.reason));
      });
    const http = new HttpClient({ fetch, timeoutMs: 20 });
    await expect(http.getJson('https://slow.test/a', 1000)).rejects.toThrow(/slow\.test.*timed out after 20 ms/);
  });

  it('rejects invalid JSON', async () => {
    const http = new HttpClient({ fetch: async () => new Response('<html>', { status: 200 }) });
    await expect(http.getJson('https://x.test/a', 1000)).rejects.toThrow('invalid JSON');
  });

  it('sends an identifying User-Agent', async () => {
    let headers: HeadersInit | undefined;
    const http = new HttpClient({
      fetch: async (_url, init) => {
        headers = init?.headers;
        return ok({});
      },
    });
    await http.getJson('https://x.test/a', 1000);
    expect((headers as Record<string, string>)['User-Agent']).toContain('nusantara-mcp');
  });
});
