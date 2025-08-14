// mmr_manager.ts — MMR GET/PUT against Firebase + integrated MMRFlow
// MMRManager: handles all Firebase MMR CRUD
// MMRFlow: start-of-game MMR+Rank push, tie-break logic, fallback reads, finalization

export class MMRManager {
  private firebase_url: string = "https://rankedturbo-default-rtdb.asia-southeast1.firebasedatabase.app";
  private readonly BASELINE = 500 as const;
  private firebaseLogged = false;

  // --- Demo seeding ---
  private readonly AUTO_SEED_DEMO = true;
  private demoSeedPending = false;
  private demoSeedDone = false;

  // 8 demo SteamID32s (two at 525 to exercise tie-break by lower SteamID)
  private readonly DEMO_MMR: Record<string, number> = {
    "10100123": 612,
    "10100124": 575,
    "10100125": 541,
    "10100126": 525, // tie A
    "10100127": 488,
    "10100128": 525, // tie B
    "10100129": 466,
    "10100130": 432,
  };

  constructor() {
    print("[MMR] MMRManager constructed");
    if (this.AUTO_SEED_DEMO) {
      this.SeedDemoMMRsAsync();
    }
  }

  // --- HTTP helper ---
  private sendHTTPRequest(
    options: { url: string; method: "GET" | "PUT"; headers?: Record<string, string>; body?: string },
    cb: (res: { StatusCode: number; Body?: string } | null) => void
  ): void {
    const req = CreateHTTPRequestScriptVM(options.method, options.url);
    req.SetHTTPRequestHeaderValue("Accept", "application/json");
    req.SetHTTPRequestHeaderValue("Cache-Control", "no-cache, no-store, max-age=0, must-revalidate");
    req.SetHTTPRequestHeaderValue("Pragma", "no-cache");
    req.SetHTTPRequestHeaderValue("If-Modified-Since", "Mon, 01 Jan 1990 00:00:00 GMT");

    if (options.headers) for (const k in options.headers) req.SetHTTPRequestHeaderValue(k, options.headers[k]);
    if (options.method === "PUT" && options.body !== undefined) {
      req.SetHTTPRequestRawPostBody("application/json", options.body);
    }

    req.Send((res) => {
      const ok = !!res && res.StatusCode >= 200 && res.StatusCode < 300;
      if (ok && !this.firebaseLogged) {
        print("[FIREBASE] Firebase working");
        this.firebaseLogged = true;
      }
      if (!ok) {
        print(`[FIREBASE][ERR] HTTP ${res ? res.StatusCode : "no-resp"} for ${options.method} ${options.url}`);
      }
      cb(ok ? res! : null);
    });
  }

  private cacheBust(): string {
    return tostring(GameRules.GetGameTime()) + "_" + tostring(RandomInt(1, 1000000));
  }

  // --- Single-player API ---
  public GetOrCreatePlayerMMRAsync(steamAccountID: string, callback: (mmr: number) => void): void {
    const url = `${this.firebase_url}/mmr/${steamAccountID}.json?cb=${this.cacheBust()}`;
    this.sendHTTPRequest({ url, method: "GET" }, (result) => {
      const ok = !!result && result.StatusCode === 200 && result.Body !== undefined;
      const body = ok ? `${result!.Body}` : "null";
      const parsed = Number(body);
      const exists = body !== "null" && parsed === parsed;
      if (exists) { callback(parsed); return; }
      this.putMMR(steamAccountID, this.BASELINE, () => callback(this.BASELINE));
    });
  }

  public UpdatePlayerMMRAsync(steamAccountID: string, newMMR: number, callback?: (v: number) => void): void {
    if (steamAccountID === "0") { callback && callback(this.BASELINE); return; }
    this.putMMR(steamAccountID, newMMR, () => { callback && callback(newMMR); });
  }

  private putMMR(steamAccountID: string, value: number, cb?: (success: boolean) => void): void {
    const url = `${this.firebase_url}/mmr/${steamAccountID}.json`;
    const body = tostring(value);
    this.sendHTTPRequest({ url, method: "PUT", headers: { ["Content-Type"]: "application/json" }, body }, (res) => {
      const success = !!res && res.StatusCode >= 200 && res.StatusCode < 300;
      cb && cb(success);
    });
  }

  // --- BULK READ (robust, no JSON.parse) ------------------------------------
  /**
   * Parse Firebase object like: {"10100123":612,"10100124":575,...}
   * We avoid JSON.parse and do a tiny tolerant parser to extract "id": number pairs.
   */
  private parseFirebaseMMRObject(raw: string): Record<string, number> {
    const out: Record<string, number> = {};
    let i = 0;
    const n = raw.length;

    const isWS = (c: string) => c === " " || c === "\n" || c === "\r" || c === "\t";
    const skipWS = () => { while (i < n && isWS(raw[i])) i++; };

    skipWS();
    if (i < n && raw[i] === "{") i++;
    while (i < n) {
      skipWS();
      if (i < n && raw[i] === "}") break;

      // Read key: \""digits\""
      if (i < n && raw[i] === "\"") {
        i++;
        let key = "";
        while (i < n && raw[i] !== "\"") {
          key += raw[i];
          i++;
        }
        if (i < n && raw[i] === "\"") i++; // closing quote

        skipWS();
        if (i < n && raw[i] === ":") i++; else break;
        skipWS();

        // Read value: optional '-' then digits
        let sign = 1;
        if (i < n && raw[i] === "-") { sign = -1; i++; }
        let digits = "";
        while (i < n && raw[i] >= "0" && raw[i] <= "9") {
          digits += raw[i];
          i++;
        }
        if (digits.length > 0) {
          const val = Number(digits) * sign;
          if (val === val) out[key] = val;
        }

        // Skip until comma or closing brace
        while (i < n && raw[i] !== "," && raw[i] !== "}") i++;
        if (i < n && raw[i] === ",") { i++; continue; }
        if (i < n && raw[i] === "}") { break; }
      } else {
        // Unexpected token; advance cautiously
        i++;
      }
    }
    return out;
  }

  public GetAllMMRsAsync(callback: (records: Record<string, number>) => void): void {
    const url = `${this.firebase_url}/mmr.json?cb=${this.cacheBust()}`;
    this.sendHTTPRequest({ url, method: "GET" }, (result) => {
      if (!result || result.Body === undefined) { print("[MMR] /mmr.json → no body"); callback({}); return; }
      const raw = `${result.Body}`;
      if (raw.trim() === "null" || raw.length === 0) { print("[MMR] /mmr.json → null/empty"); callback({}); return; }

      const parsed = this.parseFirebaseMMRObject(raw);
      const keys = Object.keys(parsed);
      print(`[MMR] BULK OK count=${keys.length}${keys.length ? " sample=" + keys.slice(0, 3).join(",") : ""}`);
      callback(parsed);
    });
  }

  // --- Fallback: read a specific list of IDs (works with stricter rules) ---
  public GetManyMMRsAsync(ids: string[], callback: (records: Record<string, number>) => void): void {
    if (!ids.length) { callback({}); return; }
    const out: Record<string, number> = {};
    let remaining = ids.length;

    const onDone = () => {
      remaining--;
      if (remaining <= 0) callback(out);
    };

    for (const id of ids) {
      const url = `${this.firebase_url}/mmr/${id}.json?cb=${this.cacheBust()}`;
      this.sendHTTPRequest({ url, method: "GET" }, (res) => {
        if (res && res.Body !== undefined) {
          const body = `${res.Body}`;
          if (body !== "null" && body.length > 0) {
            const v = Number(body);
            if (v === v) out[id] = v;
          }
        }
        onDone();
      });
    }
  }

  // --- Demo seeding ---
  public SeedDemoMMRsAsync(): void {
    if (this.demoSeedPending || this.demoSeedDone) return;
    this.demoSeedPending = true;
    print("[MMR][DEMO] Seeding 8 demo SteamIDs into Firebase…");
    const ids = Object.keys(this.DEMO_MMR);
    let remaining = ids.length;
    const done = () => {
      remaining--;
      if (remaining <= 0) {
        this.demoSeedPending = false;
        this.demoSeedDone = true;
        print("[MMR][DEMO] Done seeding demo MMRs.");
      }
    };
    for (const id of ids) this.putMMR(id, this.DEMO_MMR[id], () => done());
  }

  public isDemoSeedingComplete(): boolean { return this.demoSeedDone || !this.AUTO_SEED_DEMO; }
  public getDemoIDs(): string[] { return Object.keys(this.DEMO_MMR); }
  public getBaseline(): number { return this.BASELINE; }
}

// ---------------------------------------------------------------------------
// Integrated MMRFlow (was MMRFlow.ts)
// ---------------------------------------------------------------------------

export class MMRFlow {
  private mmr = new MMRManager();
  private cache: Record<string, number> = {};

  // ===== Setup: build cache for current lobby players (distinct steamID32) =====
  buildCacheForCurrentPlayers(): void {
    const seen: Record<string, boolean> = {};
    for (let pid = 0 as PlayerID; pid < 24; pid++) {
      if (!PlayerResource.IsValidPlayerID(pid)) continue;

      const id32 = tostring(PlayerResource.GetSteamAccountID(pid));
      if (id32 === "0" || seen[id32]) continue; // skip bots/dupes

      seen[id32] = true;
      this.mmr.GetOrCreatePlayerMMRAsync(id32, (mmr: number) => { this.cache[id32] = mmr; });
    }
  }

  // ===== Helpers =====
  private collectPlayerIDs(): string[] {
    const ids: Record<string, boolean> = {};
    for (let pid = 0 as PlayerID; pid < 24; pid++) {
      if (!PlayerResource.IsValidPlayerID(pid)) continue;
      const id32 = tostring(PlayerResource.GetSteamAccountID(pid));
      if (id32 === "0") continue;
      ids[id32] = true;
    }
    return Object.keys(ids);
  }

  // Made public so we can reuse the exact same ranking for EndScreen resend.
  public computeRanks(all: Record<string, number>): Record<string, number> {
    const entries: Array<{ id: string; mmr: number }> = [];
    for (const id in all) { const m = all[id]; if (m === m) entries.push({ id, mmr: m }); }

    // Sort: higher MMR first; on tie, lower SteamID first.
    entries.sort((a, b) => {
      if (b.mmr !== a.mmr) return b.mmr - a.mmr;
      const na = Number(a.id), nb = Number(b.id);
      if (na === na && nb === nb) return na - nb;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });

    const rank: Record<string, number> = {};
    for (let i = 0; i < entries.length; i++) rank[entries[i].id] = i + 1; // 1-based
    return rank;
  }

  // Made public for reuse in resend path when a player wasn't in the cached rank map.
  public fallbackRankFor(id: string, all: Record<string, number>, mmrVal: number): number {
    const merged: Record<string, number> = {};
    for (const k in all) merged[k] = all[k];
    merged[id] = mmrVal;
    const rankMap = this.computeRanks(merged);
    return rankMap[id] || 0;
  }

  // ===== Start-of-game push =====
  pushCurrentToClientsAtStart(): void {
    Timers.CreateTimer(0.5, () => this.tryPushStartInfo(0));
  }

  private tryPushStartInfo(attempt: number): void {
    this.mmr.GetAllMMRsAsync((allBulk) => {
      const bulkCount = Object.keys(allBulk).length;

      if (bulkCount >= 5) {
        print(`[MMR] Using BULK dataset count=${bulkCount}`);
        this.pushFromDataset(allBulk);
        return;
      }

      // If bulk failed or too small, go straight to fallback (targeted) without more bulk retries
      const playerIDs = this.collectPlayerIDs();
      const demoIDs = this.mmr.getDemoIDs ? this.mmr.getDemoIDs() : [];
      const targetIDs = this.unique([...playerIDs, ...demoIDs]);

      print(`[MMR] BULK insufficient (count=${bulkCount}) → using FALLBACK ids=${targetIDs.length}`);
      this.mmr.GetManyMMRsAsync(targetIDs, (partial) => {
        // Merge in any cache values (covers brand-new players we’ve already touched)
        for (const id in this.cache) if (partial[id] === undefined) partial[id] = this.cache[id];

        const partialCount = Object.keys(partial).length;
        if (partialCount === 0 && attempt < 3) {
          const waitSecs = 0.6;
          print(`[MMR] FALLBACK empty → retry ${attempt + 1} in ${waitSecs}s`);
          Timers.CreateTimer(waitSecs, () => this.tryPushStartInfo(attempt + 1));
          return;
        }

        this.pushFromDataset(partial);
      });
    });
  }

  private unique(xs: string[]): string[] {
    const m: Record<string, boolean> = {};
    for (const x of xs) m[x] = true;
    return Object.keys(m);
  }

  private pushFromDataset(all: Record<string, number>): void {
    const rankMap = this.computeRanks(all);

    for (let pid = 0 as PlayerID; pid < 24; pid++) {
      if (!PlayerResource.IsValidPlayerID(pid)) continue;

      const id32 = tostring(PlayerResource.GetSteamAccountID(pid));
      if (id32 === "0") continue; // skip bots

      const cached = this.cache[id32];
      const mmrKnown = cached !== undefined ? cached : all[id32];

      const send = (mmrVal: number) => {
        this.cache[id32] = mmrVal;
        const rank = rankMap[id32] || this.fallbackRankFor(id32, all, mmrVal);
        const player = PlayerResource.GetPlayer(pid);
        if (player) {
          CustomGameEventManager.Send_ServerToPlayer(player, "mmr_current", { mmr: mmrVal, rank } as any);
        }
      };

      if (mmrKnown !== undefined) {
        send(mmrKnown);
      } else {
        // Ensure a record exists, then include it in ranking with correct tie-break
        this.mmr.GetOrCreatePlayerMMRAsync(id32, (mmrVal: number) => {
          all[id32] = mmrVal;
          const recomputedRank = this.computeRanks(all)[id32] || 0;
          const player = PlayerResource.GetPlayer(pid);
          this.cache[id32] = mmrVal;
          if (player) {
            CustomGameEventManager.Send_ServerToPlayer(player, "mmr_current", { mmr: mmrVal, rank: recomputedRank } as any);
          }
        });
      }
    }
  }

  // ===== Exact HUD pipeline resend for End Screen =====
  // Re-fire the SAME "mmr_current" event for the requesting player, using the server cache.
  public sendCurrentToPlayer(pid: PlayerID): void {
    if (!PlayerResource.IsValidPlayerID(pid)) return;

    const id32 = tostring(PlayerResource.GetSteamAccountID(pid));
    if (id32 === "0") return; // bots

    const player = PlayerResource.GetPlayer(pid);
    if (!player) return;

    const mmrKnown = this.cache[id32];
    if (mmrKnown !== undefined) {
      const rank = this.computeRanks(this.cache)[id32] || this.fallbackRankFor(id32, this.cache, mmrKnown);
      CustomGameEventManager.Send_ServerToPlayer(player, "mmr_current", { mmr: mmrKnown, rank } as any);
      return;
    }

    // If somehow not in cache, ensure a record exists and then send.
    this.mmr.GetOrCreatePlayerMMRAsync(id32, (mmrVal: number) => {
      this.cache[id32] = mmrVal;
      const rank = this.computeRanks(this.cache)[id32] || 0;
      CustomGameEventManager.Send_ServerToPlayer(player, "mmr_current", { mmr: mmrVal, rank } as any);
    });
  }

  // ===== Finalization: update Firebase and send mmr_final (no NetTable writes) =====
  finalizeAndNotify(winningTeam: DotaTeam, isDoubleDown: (pid: PlayerID) => boolean): void {
    const updatedIds: string[] = [];
    const idSet: Record<string, boolean> = {};
    const oldById: Record<string, number> = {};
    const ddByPid: Record<number, boolean> = {};

    for (let pid = 0 as PlayerID; pid < 24; pid++) {
      if (!PlayerResource.IsValidPlayerID(pid)) continue;

      const id32 = tostring(PlayerResource.GetSteamAccountID(pid));
      if (id32 === "0" || idSet[id32]) continue;

      idSet[id32] = true;

      const current = this.cache[id32] !== undefined ? this.cache[id32] : this.mmr.getBaseline();
      oldById[id32] = current;

      const team = PlayerResource.GetTeam(pid) as DotaTeam;
      const doubled = !!isDoubleDown(pid);
      ddByPid[pid] = doubled;

      const base = doubled ? 50 : 25;
      const delta = team === winningTeam ? base : -base;
      const next = current + delta;

      this.mmr.UpdatePlayerMMRAsync(id32, next);
      this.cache[id32] = next;
      updatedIds.push(id32);
    }

    // Verify and notify players with old→new
    Timers.CreateTimer(0.2, () => {
      for (const id of updatedIds) {
        this.mmr.GetOrCreatePlayerMMRAsync(id, (mmr: number) => {
          print(`[MMR] id=${id} mmr=${mmr}`);

          for (let pid = 0 as PlayerID; pid < 24; pid++) {
            if (!PlayerResource.IsValidPlayerID(pid)) continue;

            const id32 = tostring(PlayerResource.GetSteamAccountID(pid));
            if (id32 !== id) continue;

            const player = PlayerResource.GetPlayer(pid);
            if (player) {
              CustomGameEventManager.Send_ServerToPlayer(player, "mmr_final", {
                old: oldById[id],
                new: mmr,
              });
            }
          }
        });
      }
    });
  }
}
