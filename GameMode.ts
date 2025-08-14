// GameMode.ts — Thin orchestrator (config, state machine, module wiring)
// Purpose: keep business logic out; delegate to DoubleDown, MMRFlow, ResultOnHeroDeath.

import { reloadable } from "./lib/tstl-utils";
import { applyTurboRules } from "./TurboRules";
import { DoubleDown } from "./DoubleDown";
import { MMRFlow } from "./mmr_manager";
import { ResultOnHeroDeath } from "./ResultOnHeroDeath";
import { Timeouts } from "./Timeouts";

declare global {
  interface CustomGameEventDeclarations {
    // Server -> UI
    "mmr_current": { mmr: number; rank: number };
    "mmr_final": { old: number; new: number; rank?: number };
    "token_count": { tokens: number };

    // UI -> Server
    "ui_panel_closed": {};
    "double_down_clicked": {};
    "endscreen_ready": {};
  }
}

declare global {
  interface CDOTAGameRules {
    Addon: GameMode;
  }
}

@reloadable
export class GameMode {
  private readonly doubleDown = new DoubleDown();
  private readonly mmrFlow = new MMRFlow();
  private readonly resultOnHeroDeath = new ResultOnHeroDeath(
    (winningTeam) => this.mmrFlow.finalizeAndNotify(winningTeam, (pid) => this.doubleDown.isOptedIn(pid))
  );
  private readonly timeouts = new Timeouts();

  public static Precache(this: void, context: CScriptPrecacheContext) {
    PrecacheResource("particle", "particles/units/heroes/hero_meepo/meepo_earthbind_projectile_fx.vpcf", context);
    PrecacheResource("soundfile", "soundevents/game_sounds_heroes/game_sounds_meepo.vsndevts", context);
  }

  public static Activate(this: void) {
    GameRules.Addon = new GameMode();
  }

  constructor() {
    this.configure();

    ListenToGameEvent("game_rules_state_change", () => this.onStateChange(), undefined);

    this.doubleDown.register();
    this.resultOnHeroDeath.register();
    this.timeouts.register();

    // End Screen requests cached MMR/Rank
    CustomGameEventManager.RegisterListener("endscreen_ready", (eventSourceIndex, data) => {
      const player = PlayerResource.GetPlayer(eventSourceIndex as PlayerID);
      if (!player) return;

      const pid = player.GetPlayerID() as PlayerID;
      this.mmrFlow.sendCurrentToPlayer(pid); // ✅ Same pipeline HUD uses
    });
  }

  private configure(): void {
    GameRules.SetCustomGameTeamMaxPlayers(DotaTeam.GOODGUYS, 5);
    GameRules.SetCustomGameTeamMaxPlayers(DotaTeam.BADGUYS, 5);
    applyTurboRules();
  }

  private onStateChange(): void {
    const state = GameRules.State_Get();

    if (state === GameState.CUSTOM_GAME_SETUP) {
      print("[BOTS] Bots Added");
      for (let i = 0; i < 5; i++) {
        Tutorial.AddBot("npc_dota_hero_lina", "", "", false);
      }
      this.mmrFlow.buildCacheForCurrentPlayers();
    }

    if (state === GameState.CUSTOM_GAME_SETUP && IsInToolsMode()) {
      Timers.CreateTimer(3, () => GameRules.FinishCustomGameSetup());
    }

    if (state === GameState.PRE_GAME) {
      this.doubleDown.reset();
      Timers.CreateTimer(0.2, () => this.startGame());
    }
  }

  private startGame(): void {
    print("[ANNOUNCEMENT] Game starting!");
    this.mmrFlow.pushCurrentToClientsAtStart();
    this.doubleDown.pushTokenCountsToClientsAtStart();
  }

  public Reload() {
    print("Script reloaded!");
  }
}
