// TurboRules.ts — Centralized Turbo rules + filters
// Purpose: Hold all Turbo-like toggles and the XP/Gold filters; provide a single applyTurboRules() entry.

export const TURBO_SETTINGS = {
  // NOTE: Testing values for faster iteration; we’ll tune to real Turbo later.
  heroSelectionTime: 20, // Lobby: seconds to pick a hero
  strategyTime: 0,       // After pick, before load-in
  showcaseTime: 0,       // Pre-intro showcase
  preGameTime: 30,       // PRE_GAME length (Turbo is shorter than default)
  respawnTimeScale: 0.5, // Gameplay: halve respawn times
};

// A simple non-null context object for filters (engine requires an object)
const FILTER_CTX: {} = {};

/**
 * applyTurboRules
 * One-call orchestrator that enables Turbo-like gameplay and registers multipliers.
 * - Shop/courier/sell-anywhere toggles
 * - No gold loss on death
 * - Faster respawns
 * - Shorter lobby/pregame timings
 * - XP/Gold filters (x2)
 */
export function applyTurboRules(): void {
  const gme = GameRules.GetGameModeEntity();

  // --- Core Turbo-like toggles (shop, courier, sell-anywhere, gold on death, same-hero) ---
  GameRules.SetUseUniversalShopMode(true);
  gme.SetCanSellAnywhere(true);
  gme.SetFreeCourierModeEnabled(true);
  gme.SetUseTurboCouriers(true);
  gme.SetLoseGoldOnDeath(false);
  GameRules.SetSameHeroSelectionEnabled(false);

  // --- Pace & runes (respawns and default rune logic) ---
  gme.SetRespawnTimeScale(TURBO_SETTINGS.respawnTimeScale);
  gme.SetUseDefaultDOTARuneSpawnLogic(true);

  // --- Lobby timings (shorter pre-game flow) ---
  GameRules.SetShowcaseTime(TURBO_SETTINGS.showcaseTime);
  GameRules.SetStrategyTime(TURBO_SETTINGS.strategyTime);
  GameRules.SetHeroSelectionTime(TURBO_SETTINGS.heroSelectionTime);
  GameRules.SetPreGameTime(TURBO_SETTINGS.preGameTime);

  // --- Filters (XP/Gold multipliers) ---
  gme.SetModifyExperienceFilter(xpFilter, FILTER_CTX);
  gme.SetModifyGoldFilter(goldFilter, FILTER_CTX);

  print("[RULES] Turbo rules + filters applied");
}

// --- Filters: simple multipliers for XP and Gold ---
function xpFilter(e: any): boolean {
  e.experience = e.experience * 2;
  return true;
}

function goldFilter(e: any): boolean {
  e.gold = e.gold * 2;
  return true;
}

/* =========================
   TURBO FEATURE NOTES (KV)
   =========================
   TP Halved Cooldown & BoT:
     - Implemented via KV overrides in: game/scripts/npc/npc_items_custom.txt
     - Keys: item_tpscroll=40, item_travel_boots=20, item_travel_boots_2=20
     - NOTE: BOOTS OF TRAVEL “Town Portal Scroll Cooldown” LOWERING TO 20 IS NOT RESOLVED.

   Tower Modifiers:
     - Implemented via KV overrides in: game/scripts/npc/npc_units_custom.txt
     - Tier 1 only (all lanes): HP=1350, Armor=9
       goodguys_tower1_top/mid/bot, badguys_tower1_top/mid/bot

   Early Availability (Raindrops & Shard):
     - Implemented via KV overrides in: game/scripts/npc/npc_items_custom.txt
     - item_infused_raindrop & item_aghanims_shard: ItemInitialStockTime=0, ItemStockMax=0 (unlimited)
*/
