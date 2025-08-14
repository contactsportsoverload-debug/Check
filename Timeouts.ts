// src/vscripts/Timeouts.ts
// Timeouts.ts — early join-time kick module for temporary timeouts
// TSTL-safe: no BigInt; we do NOT derive Steam32 from Steam64 (xuid).
// Strategy:
//   (1) Try to kick during `player_connect` by parsing Steam2 "networkid" → Steam32.
//   (2) Fallback: kick on `player_connect_full` using PlayerResource.GetSteamAccountID(pid).

export class Timeouts {
  // SteamID32 list of players to kick on join
  private readonly BANLIST = new Set<number>([
    0, // Paul (for testing)
  ]);

  /** Call once during server startup to register listeners */
  public register(): void {
    ListenToGameEvent("player_connect", (ev) => this.onPlayerConnect(ev as any), undefined);
    ListenToGameEvent("player_connect_full", (ev) => this.onPlayerConnectFull(ev as any), undefined);
  }

  // ============ EARLY HOOK ============
  private onPlayerConnect(event: {
    userid: number;        // always present (used by kickid)
    name?: string;
    // Some builds expose Steam2 network string "STEAM_1:X:Y"
    networkid?: string;
    // We intentionally ignore "xuid" (Steam64) to avoid 64-bit precision issues in Lua.
  }): void {
    const userID = event.userid;
    const steam32 = this.trySteam32FromSteam2(event.networkid);

    print(`[Timeouts][connect] userid=${userID} netid=${event.networkid ?? ""} -> steam32=${steam32 ?? "?"}`);

    if (steam32 != null && this.BANLIST.has(steam32)) {
      print(`[Timeouts][connect] Early kick steam32=${steam32}`);
      SendToServerConsole(`kickid ${userID} "Temporary timeout"`);
    }
    // If we couldn't resolve Steam32 here, `player_connect_full` will handle it.
  }

  /** Parse Steam2 "STEAM_1:X:Y" into Steam32 (Y*2 + X). Returns undefined if not parseable. */
  private trySteam32FromSteam2(networkid?: string): number | undefined {
    if (!networkid) return undefined;
    if (networkid.indexOf("STEAM_") !== 0) return undefined; // accept STEAM_0 and STEAM_1 forms

    const parts = networkid.split(":"); // ["STEAM_1", "X", "Y"]
    if (parts.length !== 3) return undefined;

    const X = parseInt(parts[1], 10);
    const Y = parseInt(parts[2], 10);
    if (!Number.isFinite(X) || !Number.isFinite(Y)) return undefined;

    return Y * 2 + X;
  }

  // ============ RELIABLE FALLBACK ============
  private onPlayerConnectFull(event: {
    userid: number; // Source "userID" used by `kickid`
    index: number;  // Entity index of the player entity
  }): void {
    const userID = event.userid;
    const entIndex = event.index as EntityIndex;

    // Minimal typing shim so TS allows GetPlayerID()
    interface HasGetPlayerID { GetPlayerID(): PlayerID; }

    const player = EntIndexToHScript(entIndex) as unknown as HasGetPlayerID | undefined;
    if (!player) return;

    const playerID = player.GetPlayerID();
    if (playerID == null || playerID < 0) return;

    const steam32 = PlayerResource.GetSteamAccountID(playerID);
    print(`[Timeouts][connect_full] pid=${playerID} steam32=${steam32} userID=${userID}`);

    if (steam32 != null && this.BANLIST.has(steam32)) {
      print(`[Timeouts][connect_full] Kicking steam32=${steam32}`);
      SendToServerConsole(`kickid ${userID} "Temporary timeout"`);
    }
  }
}
