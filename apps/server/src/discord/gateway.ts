// Dauerverbindung zu Discord (Gateway, WebSocket): Ereignisse wie neue Nachrichten, Thread-Änderungen und
// Knöpfe/Formulare (INTERACTION_CREATE, solange im Developer Portal keine Interactions-URL eingetragen ist).
// Doku: https://discord.com/developers/docs/events/gateway

/** Intents: welche Ereignisse wir wollen */
export const INTENTS = {
	GUILDS: 1 << 0,
	/** privilegiert: im Developer Portal „Server Members Intent“ einschalten */
	GUILD_MEMBERS: 1 << 1,
	/** Bann-Ereignisse (für das Log) */
	GUILD_MODERATION: 1 << 2,
	GUILD_MESSAGES: 1 << 9,
	/** privilegiert: „Message Content Intent“ (Log gelöschter/bearbeiteter Nachrichten, Spam-Schutz) */
	MESSAGE_CONTENT: 1 << 15,
};

/** Fehler-Codes beim Schließen, bei denen ein neuer Versuch nichts bringt */
const ENDGUELTIG: Record<number, string> = {
	4004: "Bot-Token falsch (DISCORD_BOT_TOKEN)",
	4010: "ungültiger Shard",
	4011: "Sharding nötig",
	4012: "ungültige API-Version",
	4013: "ungültige Intents",
	4014: "Intent nicht freigeschaltet: im Developer Portal → Bot → „Server Members Intent“ und „Message Content Intent“ einschalten",
};


export type Ereignis = { t: string; d: unknown };
type Paket = { op: number; d?: unknown; s?: number | null; t?: string | null };

/** kleinster Teil von WebSocket, den wir brauchen (für Tests austauschbar) */
export type Socket = {
	send(daten: string): void;
	close(code?: number): void;
	onopen: ((ev: unknown) => void) | null;
	onmessage: ((ev: { data: unknown }) => void) | null;
	onclose: ((ev: { code: number; reason: string }) => void) | null;
	onerror: ((ev: unknown) => void) | null;
};

export type GatewayOptionen = {
	token: string;
	intents: number;
	beiEreignis: (e: Ereignis) => void | Promise<void>;
	/** Standard: echter WebSocket */
	oeffne?: (url: string) => Socket;
	/** Basis-URL (Standard wss://gateway.discord.gg) */
	url?: string;
	log?: (text: string) => void;
	/** Wartezeit vor neuem Versuch (ms), für Tests klein */
	warte?: (versuch: number) => number;	/** Status und Aktivität beim Anmelden (aus den Einstellungen) */
	praesenz?: () => unknown;
};

export class Gateway {
	private ws: Socket | null = null;
	private seq: number | null = null;
	private sessionId: string | null = null;
	private resumeUrl: string | null = null;
	private takt: ReturnType<typeof setInterval> | null = null;
	private ackOffen = false;
	private versuch = 0;
	private gestoppt = false;
	/** true, sobald READY oder RESUMED kam (für /health) */
	verbunden = false;

	constructor(private o: GatewayOptionen) {}

	start() {
		this.gestoppt = false;
		this.verbinde(false);
	}

	stop() {
		this.gestoppt = true;
		this.aufraeumen();
		this.ws?.close(1000);
		this.ws = null;
	}

	/** Status und Aktivität sofort ändern. Ohne Verbindung: kommt beim nächsten Anmelden mit. */
	praesenzSetzen(p: unknown) {
		if (!this.ws || !this.verbunden) return false;
		this.senden({ op: 3, d: p });
		return true;
	}

	private log(text: string) {
		(this.o.log ?? console.log)(`gateway: ${text}`);
	}

	private verbinde(fortsetzen: boolean) {
		const basis =
			(fortsetzen && this.resumeUrl) ||
			this.o.url ||
			"wss://gateway.discord.gg";
		const url = `${basis}/?v=10&encoding=json`;
		const oeffne =
			this.o.oeffne ?? ((u: string) => new WebSocket(u) as unknown as Socket);
		const ws = oeffne(url);
		this.ws = ws;
		ws.onmessage = (ev) => {
			if (this.ws !== ws) return;
			let p: Paket;
			try {
				p = JSON.parse(String(ev.data));
			} catch {
				return;
			}
			this.paket(p, fortsetzen);
		};
		ws.onclose = (ev) => {
			if (this.ws !== ws) return;
			this.aufraeumen();
			this.ws = null;
			if (this.gestoppt) return;
			const grund = ENDGUELTIG[ev.code];
			if (grund) {
				this.log(
					`Verbindung beendet (${ev.code}): ${grund}. Kein neuer Versuch.`,
				);
				this.gestoppt = true;
				return;
			}
			// 4007 (falsche Seq) / 4009 (Zeit abgelaufen): neu anmelden statt fortsetzen
			const nochmal = ![4007, 4009].includes(ev.code) && !!this.sessionId;
			if (!nochmal) this.sitzungVergessen();
			this.log(`getrennt (${ev.code}), neuer Versuch`);
			this.neuerVersuch(nochmal);
		};
		ws.onerror = () => {
			/* onclose folgt */
		};
	}

	private neuerVersuch(fortsetzen: boolean) {
		this.versuch++;
		const ms = this.o.warte
			? this.o.warte(this.versuch)
			: Math.min(60_000, 1000 * 2 ** Math.min(this.versuch, 6)) *
				(0.5 + Math.random() / 2);
		setTimeout(() => {
			if (!this.gestoppt) this.verbinde(fortsetzen);
		}, ms);
	}

	private sitzungVergessen() {
		this.sessionId = null;
		this.resumeUrl = null;
		this.seq = null;
	}

	private aufraeumen() {
		if (this.takt) clearInterval(this.takt);
		this.takt = null;
		this.verbunden = false;
	}

	private senden(p: Paket) {
		this.ws?.send(JSON.stringify(p));
	}

	private herzschlag() {
		this.senden({ op: 1, d: this.seq });
	}

	private paket(p: Paket, fortsetzen: boolean) {
		if (typeof p.s === "number") this.seq = p.s;
		switch (p.op) {
			case 10: {
				// Hello: Takt starten, dann anmelden oder fortsetzen
				const intervall = (p.d as { heartbeat_interval: number })
					.heartbeat_interval;
				this.ackOffen = false;
				this.takt = setInterval(() => {
					if (this.ackOffen) {
						// keine Antwort auf den letzten Herzschlag: Verbindung ist tot
						this.log("kein Herzschlag-Echo, verbinde neu");
						this.ws?.close(4900);
						return;
					}
					this.ackOffen = true;
					this.herzschlag();
				}, intervall);
				if (fortsetzen && this.sessionId) {
					this.senden({
						op: 6,
						d: {
							token: this.o.token,
							session_id: this.sessionId,
							seq: this.seq,
						},
					});
				} else {
					this.senden({
						op: 2,
						d: {
							token: this.o.token,
							intents: this.o.intents,
							properties: {
								os: "linux",
								browser: "fairdesk",
								device: "fairdesk",
							},
							...(this.o.praesenz ? { presence: this.o.praesenz() } : {}),
						},
					});
				}
				break;
			}
			case 11:
				this.ackOffen = false;
				break;
			case 1:
				this.herzschlag();
				break;
			case 7:
				// Discord bittet um neue Verbindung
				this.ws?.close(4901);
				break;
			case 9: {
				// Sitzung ungültig. d = true: fortsetzen geht noch
				if (!p.d) this.sitzungVergessen();
				this.ws?.close(4902);
				break;
			}
			case 0: {
				if (p.t === "READY") {
					const d = p.d as { session_id: string; resume_gateway_url: string };
					this.sessionId = d.session_id;
					this.resumeUrl = d.resume_gateway_url;
					this.verbunden = true;
					this.versuch = 0;
					this.log("verbunden");
				} else if (p.t === "RESUMED") {
					this.verbunden = true;
					this.versuch = 0;
					this.log("fortgesetzt");
					// Änderung während der Trennung nachreichen
					if (this.o.praesenz) this.senden({ op: 3, d: this.o.praesenz() });
				}
				if (p.t) {
					Promise.resolve()
						.then(() => this.o.beiEreignis({ t: p.t as string, d: p.d }))
						.catch((e) =>
							this.log(`Fehler bei ${p.t}: ${(e as Error).message}`),
						);
				}
				break;
			}
		}
	}
}
