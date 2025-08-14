// multiteam_end_screen.ts
// End Screen: show MMR and Rank using the SAME events as HUD (no Firebase calls here).

"use strict";

$.Msg("EndScreen panorama loaded (MMR/Rank)");

// Helpers
function byId<T extends Panel = Panel>(id: string): T | null {
  return $.GetContextPanel().FindChildTraverse(id) as T | null;
}
function setText(id: string, value: string) {
  const p = byId<LabelPanel>(id);
  if (p) p.text = value;
}
function render(mmr?: number, rank?: number) {
  if (typeof mmr === "number" && !isNaN(mmr)) {
    setText("EndMMRText", `MMR: ${mmr}`);
  } else {
    setText("EndMMRText", "MMR: ---");
  }

  if (typeof rank === "number" && !isNaN(rank) && rank > 0) {
    setText("EndRankText", `Rank: ${rank}`);
  } else {
    setText("EndRankText", "Rank: ---");
  }
}

// Start-of-game feed (mirrors HUD)
GameEvents.Subscribe("mmr_current", (data: { mmr?: number; rank?: number }) => {
  render(Number(data?.mmr), Number(data?.rank));
});

// Postgame finalized values (prefer the NEW; rank may be included later)
GameEvents.Subscribe("mmr_final", (data: { old?: number; new?: number; rank?: number }) => {
  const finalMMR = Number(data?.new);
  const finalRank = Number((data as any)?.rank);
  render(isNaN(finalMMR) ? undefined : finalMMR, isNaN(finalRank) ? undefined : finalRank);
});

// Tell server the End Screen is ready → it will resend cached mmr_current for this player.
(function init() {
  $.Schedule(0.03, () => {
    GameEvents.SendCustomGameEventToServer("endscreen_ready", {});
  });
})();
