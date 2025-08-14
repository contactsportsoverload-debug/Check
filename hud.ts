// hud.ts — Double Down + Collapsible Info Panel (MMR + Rank reads here; bottom-left badge removed)

$.Msg("Hud panorama loaded");

const PROMO_URL = "https://www.youtube.com/watch?v=m1kkTl7KKYI";

/* -------------------- helpers -------------------- */
function byId<T extends Panel = Panel>(id: string): T | null {
  return $.GetContextPanel().FindChildTraverse(id) as T | null;
}

/* -------------------- Token UI state -------------------- */
let tokenCount: number | undefined;

function renderTokenTitle(n: number | undefined): void {
  const title = byId<LabelPanel>("DDTokens");
  if (!title) return;
  const shown = (typeof n === "number" && !isNaN(n)) ? String(n) : "--";
  title.text = `MMR DOUBLEDOWN TOKEN (${shown})`;
}
function setTokenCount(n: number): void {
  tokenCount = n;
  renderTokenTitle(n);
  const actionLabel = byId<LabelPanel>("DDActionLabel");
  if (actionLabel) actionLabel.text = (n > 0) ? "PREDICT YOUR VICTORY!" : "WATCH GUIDE";
}

/* -------------------- Double Down -------------------- */
function OnDoubleDownClicked(): void {
  if ((tokenCount ?? 0) > 0) {
    $.Msg("[DOUBLE DOWN] button pressed (has tokens)");
    GameEvents.SendCustomGameEventToServer("double_down_clicked", {});
    const dd = byId<Panel>("DoubleDown");
    if (dd) dd.DeleteAsync(0);
  } else {
    $.Msg("[DOUBLE DOWN] no tokens → opening guide");
    OnPromoClicked();
  }
}
function OnDoubleDownCloseClicked(): void {
  const dd = byId<Panel>("DoubleDown");
  if (dd) dd.DeleteAsync(0);
}

/* -------------------- Promo open -------------------- */
function openExternalURL(url: string): void {
  const panel = $.GetContextPanel();
  const overlay: any = (globalThis as any).SteamOverlayAPI;
  try { if (overlay && typeof overlay.OpenURL === "function") { overlay.OpenURL(url); return; } } catch (e) {}
  try { if (overlay && typeof overlay.OpenURL === "function") { overlay.OpenURL("steam://openurl/" + url); return; } } catch (e) {}
  try { $.DispatchEvent("ExternalBrowserGoToURL", panel as any, url as any); return; } catch (e) {}
  try { $.DispatchEvent("OpenExternalBrowser", panel as any, url as any); return; } catch (e) {}
  try { $.DispatchEvent("OpenURL", panel as any, url as any); return; } catch (e) {}
  $.Msg("[PROMO] All URL open attempts failed");
}
function OnPromoClicked(): void { openExternalURL(PROMO_URL); }

/* -------------------- MMR + Rank feed (Info panel only) -------------------- */
let startMMR: number | undefined;
GameEvents.Subscribe("mmr_current", (data: { mmr?: number; rank?: number }) => {
  const mmr = Number(data && data.mmr);
  const rank = Number(data && data.rank);
  if (!isNaN(mmr)) {
    if (startMMR === undefined) startMMR = mmr;
    const infoMMR = byId<LabelPanel>("InfoMMRText");
    if (infoMMR) {
      const rankStr = (!isNaN(rank) && rank > 0) ? ` (Rank #${rank})` : "";
      infoMMR.text = `MMR: ${mmr}${rankStr}`;
    }

    // Optional: still update #MMRLabel if present (e.g., in tools builds)
    const badge = byId<LabelPanel>("MMRLabel");
    if (badge) {
      const rankStr = (!isNaN(rank) && rank > 0) ? ` (Rank #${rank})` : "";
      badge.text = `MMR: ${mmr}${rankStr}`;
    }
  }
});

/* -------------------- Token feed -------------------- */
GameEvents.Subscribe("token_count", (data: { tokens?: number }) => {
  const n = Number(data && data.tokens);
  if (!isNaN(n)) setTokenCount(n);
});
renderTokenTitle(undefined);

/* -------------------- InfoPanel collapse/expand -------------------- */
function OnInfoCollapseClicked(): void {
  const panel = byId<Panel>("InfoPanel");
  const nub = byId<Button>("InfoExpandNub");
  if (!panel || !nub) return;
  panel.AddClass("Collapsed");
  (nub as any).visible = true;
}
function OnInfoExpandClicked(): void {
  const panel = byId<Panel>("InfoPanel");
  const nub = byId<Button>("InfoExpandNub");
  if (!panel || !nub) return;
  panel.RemoveClass("Collapsed");
  (nub as any).visible = false;
}
(function initInfoPanel() {
  const nub = byId<Button>("InfoExpandNub");
  if (nub) (nub as any).visible = false;
})();

/* -------------------- expose for XML -------------------- */
($.GetContextPanel() as any).OnDoubleDownClicked = OnDoubleDownClicked;
($.GetContextPanel() as any).OnDoubleDownCloseClicked = OnDoubleDownCloseClicked;
($.GetContextPanel() as any).OnPromoClicked = OnPromoClicked;
($.GetContextPanel() as any).OnInfoCollapseClicked = OnInfoCollapseClicked;
($.GetContextPanel() as any).OnInfoExpandClicked = OnInfoExpandClicked;
