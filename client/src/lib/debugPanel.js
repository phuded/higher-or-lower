// Open the game with ?debug to see the screen sizes this browser reports and anything wider
// than the screen. For checking phones we can't test here (like Chrome on a closed iPhone Duo).
export function showDebugPanel() {
  const probe = document.createElement("div");
  probe.style.cssText = "position:fixed;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)";
  document.body.appendChild(probe);

  const panel = document.createElement("pre");
  panel.style.cssText = "position:fixed;left:8px;top:70px;z-index:9999;max-width:70vw;margin:0;padding:8px;border-radius:8px;background:rgba(0,0,0,.85);color:#7CFC9A;font:11px/1.35 ui-monospace,monospace;white-space:pre-wrap;pointer-events:none";
  document.body.appendChild(panel);

  const update = () => {
    const doc = document.documentElement;
    const inset = getComputedStyle(probe);
    const vv = window.visualViewport;
    const limit = doc.clientWidth;
    const wide = [...document.querySelectorAll("body *")]
      .filter((element) => element !== panel && element.getBoundingClientRect().right > limit + 1)
      .slice(0, 4)
      .map((element) => `${element.tagName.toLowerCase()}.${String(element.className).split(" ").slice(0, 2).join(".")} → ${Math.round(element.getBoundingClientRect().right)}`);
    panel.textContent = [
      navigator.userAgent.match(/CriOS|FxiOS|EdgiOS|Version\/[\d.]+ Mobile/)?.[0] || "browser?",
      `window ${innerWidth}×${innerHeight}  page ${doc.clientWidth} (scroll ${doc.scrollWidth})`,
      `visual ${vv ? `${Math.round(vv.width)}×${Math.round(vv.height)} @${vv.scale.toFixed(2)} left ${Math.round(vv.offsetLeft)}` : "?"}`,
      `screen ${screen.width}×${screen.height}  dpr ${devicePixelRatio}`,
      `safe area T${inset.paddingTop} R${inset.paddingRight} B${inset.paddingBottom} L${inset.paddingLeft}`,
      `body padding R ${getComputedStyle(document.body).paddingRight}  home-screen app ${window.matchMedia("(display-mode: standalone)").matches ? "yes" : "no"}`,
      `short+narrow layout: ${matchMedia("(max-height: 600px) and (max-width: 599px)").matches}`,
      wide.length ? `wider than page:\n  ${wide.join("\n  ")}` : "nothing wider than the page"
    ].join("\n");
  };

  update();
  window.addEventListener("resize", update);
  window.setInterval(update, 1500);
}
