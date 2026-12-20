// The iPhone Duo's closed screen has a status column down its right-hand side. Safari lays
// the page out to the left of it (a 466px-wide screen gives a page about 382px wide). A
// browser that gives the page the full width would put the right of the page under that
// column: then keep everything clear of it ourselves. Only for that screen's nearly square
// shape, so ordinary phones (much taller than wide) are never touched.
const COLUMN = 84;

function safeAreaRight() {
  const probe = document.createElement("div");
  probe.style.cssText = "position:fixed;visibility:hidden;padding-right:env(safe-area-inset-right)";
  document.body.appendChild(probe);
  const inset = parseFloat(getComputedStyle(probe).paddingRight) || 0;
  probe.remove();
  return inset;
}

export function keepClearOfFoldColumn() {
  const update = () => {
    const width = Math.min(screen.width, screen.height);
    const height = Math.max(screen.width, screen.height);
    const outerScreen = width < 500 && width / height > 0.6;
    const portrait = window.innerHeight > window.innerWidth;
    const fullWidth = window.innerWidth >= width - 8;
    const gap = outerScreen && portrait && fullWidth && safeAreaRight() < 1 ? COLUMN : 0;
    document.documentElement.style.setProperty("--fold-column", `${gap}px`);
  };
  update();
  window.addEventListener("resize", update);
}
