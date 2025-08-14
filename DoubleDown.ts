// DoubleDown.ts — Handle opt-ins from UI and simple announce
// Purpose: keep Double Down logic isolated (tracking + listener + announce).

export class DoubleDown {
  // Per-match memory: PlayerID -> opted-in?
  private optedIn: Partial<Record<PlayerID, boolean>> = {};

  // Hardcoded token policy for now
  private readonly PAUL_STEAM_ID32 = "1507744763"; // Paul's SteamID32
  private tokensById: Record<string, number> = {};

  // ===== Lifecycle =====
  register(): void {
    CustomGameEventManager.RegisterListener(
      "double_down_clicked",
      (_src, data) => this.onClicked(data as { PlayerID?: PlayerID } & Record<string, any>)
    );
  }

  reset(): void {
    this.optedIn = {};
    this.tokensById = {};
    this.initTokensForCurrentPlayers();
  }

  // Initialize per-player token counts
  private initTokensForCurrentPlayers(): void {
    const seen: Record<string, boolean> = {};
    for (let pid = 0 as PlayerID; pid < 24; pid++) {
      if (!PlayerResource.IsValidPlayerID(pid)) continue;
      const id32 = tostring(PlayerResource.GetSteamAccountID(pid));
      if (id32 === "0" || seen[id32]) continue;
      seen[id32] = true;
      this.tokensById[id32] = (id32 === this.PAUL_STEAM_ID32) ? 3 : 0;
    }
  }

  // ===== NEW: Push token counts to clients at start =====
  public pushTokenCountsToClientsAtStart(): void {
    Timers.CreateTimer(0.5, () => {
      for (let pid = 0 as PlayerID; pid < 24; pid++) {
        if (!PlayerResource.IsValidPlayerID(pid)) continue;
        const id32 = tostring(PlayerResource.GetSteamAccountID(pid));
        if (id32 === "0") continue;
        const tokens = this.getTokensBySteamID(id32);
        const player = PlayerResource.GetPlayer(pid);
        if (player) {
          CustomGameEventManager.Send_ServerToPlayer(player, "token_count", { tokens });
        }
      }
    });
  }

  // ===== Query API =====
  isOptedIn(pid: PlayerID): boolean {
    return !!this.optedIn[pid];
  }

  public getTokens(pid: PlayerID): number {
    const id32 = tostring(PlayerResource.GetSteamAccountID(pid));
    return this.getTokensBySteamID(id32);
  }

  private getTokensBySteamID(id32: string): number {
    return this.tokensById[id32] ?? 0;
  }

  private tryConsumeOneToken(pid: PlayerID): boolean {
    const id32 = tostring(PlayerResource.GetSteamAccountID(pid));
    const current = this.getTokensBySteamID(id32);
    if (current <= 0) return false;
    this.tokensById[id32] = current - 1;
    const player = PlayerResource.GetPlayer(pid);
    if (player) {
      CustomGameEventManager.Send_ServerToPlayer(player, "token_count", { tokens: this.tokensById[id32] });
    }
    return true;
  }

  // ===== Internal handlers =====
  private onClicked(event: { PlayerID?: PlayerID } & Record<string, any>): void {
    const pid = event?.PlayerID;
    if (pid === undefined || !PlayerResource.IsValidPlayerID(pid)) return;
    if (!this.tryConsumeOneToken(pid)) {
      print(`[DOUBLE DOWN] pid=${pid} attempted without tokens`);
      return;
    }
    if (this.optedIn[pid]) {
      print(`[DOUBLE DOWN] pid=${pid} already opted in`);
      return;
    }
    this.optedIn[pid] = true;
    print(`[DOUBLE DOWN] pid=${pid} opted in (token consumed)`);
    const name = PlayerResource.GetPlayerName(pid);
    GameRules.SendCustomMessage(`${name}: I doubled down!`, 0, 0);
  }
}
