// events.ts
// Purpose: Panorama type mappings so TS knows your custom events.
// Fixes "Argument of type '{}' is not assignable to parameter of type 'never'".

export {}; // make this file a module so `declare global` is allowed

declare global {
  // ---- Custom game events ----
  interface CustomGameEventDeclarations {
    // UI -> Server
    "double_down_clicked": {};
    "ui_panel_closed": {};
    "rturbo_play_again": {};
    "rturbo_exit": {};
    "endscreen_ready": {}; // ← added

    // Server -> UI
    "mmr_current": { mmr: number; rank: number }; // includes rank
    "mmr_final": { old: number; new: number };    // (rank may be added later server-side)
    "token_count": { tokens: number };            // token count for DoubleDown HUD
  }
}
