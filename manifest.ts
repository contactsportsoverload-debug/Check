// manifest.ts — Panorama UI manifest boot hook
// Purpose: runs as the HUD manifest loads; handy for early init checks/logging.
$.Msg("[UI] manifest loaded");

// Disable Valve's default endgame scoreboard so only our custom EndScreen shows
GameUI.SetDefaultUIEnabled(DotaDefaultUIElement_t.DOTA_DEFAULT_UI_ENDGAME, false);
