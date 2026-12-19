// Discord-REST ohne Bibliothek. Doku: https://discord.com/developers/docs/reference
export const API = "https://discord.com/api/v10";

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;
export type Rest = (method: string, path: string, body?: unknown) => Promise<unknown>;

/** REST-Aufruf mit Bot-Token. Bei 429 einmal warten (so lange wie Discord sagt, höchstens 10 s). Fehler → Exception. */
export function makeRest(token: string, f: Fetch = fetch): Rest {
  return async (method, path, body) => {
    for (let attempt = 0; ; attempt++) {
      const res = await f(`${API}${path}`, {
        method,
        headers: {
          authorization: `Bot ${token}`,
          "content-type": "application/json",
          "user-agent": "DiscordBot (https://github.com/DrBroty/fairdesk, 1)",
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(15_000),
      });
      if (res.status === 429 && attempt === 0) {
        const s = Number(((await res.json().catch(() => ({}))) as { retry_after?: number }).retry_after) || 1;
        await Bun.sleep(Math.min(s, 10) * 1000);
        continue;
      }
      if (!res.ok) throw new Error(`Discord ${res.status}: ${(await res.text()).slice(0, 300)}`);
      return res.status === 204 ? null : res.json();
    }
  };
}
