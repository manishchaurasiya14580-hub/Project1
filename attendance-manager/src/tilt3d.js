// Smooth, hardware-accelerated 3D perspective tilt & specular light engine.
// Uses a single delegated pointer listener for zero-overhead silky 60fps interaction.

const TILT_TARGETS = [
  { selector: ".stat-card", maxTilt: 8, scale: 1.022, liftZ: 14 },
  { selector: ".employee-welcome", maxTilt: 3.5, scale: 1.006, liftZ: 8 },
  { selector: ".factory-dashboard-heading", maxTilt: 2.5, scale: 1.004, liftZ: 6 },
  { selector: ".quick-actions > button", maxTilt: 7, scale: 1.02, liftZ: 10 },
  { selector: ".announcement-item", maxTilt: 3.5, scale: 1.008, liftZ: 6 },
  { selector: ".auth-card", maxTilt: 3.2, scale: 1.003, liftZ: 8 },
  { selector: ".offline-card", maxTilt: 4.5, scale: 1.008, liftZ: 10 },
  { selector: ".support-thread", maxTilt: 4.5, scale: 1.01, liftZ: 6 },
  { selector: ".showcase-card", maxTilt: 5.5, scale: 1.018, liftZ: 12 },
  { selector: ".factory-pulse-panel, .factory-roster-panel", maxTilt: 2.2, scale: 1.003, liftZ: 5 }
];

const ALL_SELECTORS = TILT_TARGETS.map((t) => t.selector).join(", ");
const reducedMotion = typeof window !== "undefined" && window.matchMedia
  ? window.matchMedia("(prefers-reduced-motion: reduce)")
  : { matches: false };

let initialized = false;
let activeElement = null;
let rafPending = false;
let pendingEvent = null;

function getConfig(element) {
  for (const config of TILT_TARGETS) {
    if (element.matches(config.selector)) return config;
  }
  return null;
}

function resetElement(element) {
  if (!element) return;
  element.classList.remove("tilt-3d-active");
  element.style.removeProperty("--tilt-rx");
  element.style.removeProperty("--tilt-ry");
  element.style.removeProperty("--tilt-s");
  element.style.removeProperty("--tilt-z");
  element.style.removeProperty("--glare-x");
  element.style.removeProperty("--glare-y");
  element.style.removeProperty("--glare-op");
}

function applyPointerTilt() {
  rafPending = false;
  const event = pendingEvent;
  if (!event || reducedMotion.matches) return;
  if (event.pointerType === "touch") return;

  const target = event.target instanceof Element ? event.target.closest(ALL_SELECTORS) : null;
  if (!target) {
    if (activeElement) {
      resetElement(activeElement);
      activeElement = null;
    }
    return;
  }

  // Keep interactive form inputs rock-steady when focused inside a card
  if (target.matches(".auth-card") && event.target instanceof Element && event.target.closest("input, textarea, select")) {
    resetElement(target);
    activeElement = null;
    return;
  }

  if (activeElement && activeElement !== target) {
    resetElement(activeElement);
  }
  activeElement = target;

  const config = getConfig(target);
  if (!config) return;

  const rect = target.getBoundingClientRect();
  if (!rect.width || !rect.height) return;

  const px = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
  const py = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
  const rx = (0.5 - py) * config.maxTilt * 2;
  const ry = (px - 0.5) * config.maxTilt * 2;

  target.classList.add("tilt-3d-active");
  target.style.setProperty("--tilt-rx", `${rx.toFixed(2)}deg`);
  target.style.setProperty("--tilt-ry", `${ry.toFixed(2)}deg`);
  target.style.setProperty("--tilt-s", `${config.scale}`);
  target.style.setProperty("--tilt-z", `${config.liftZ}px`);
  target.style.setProperty("--glare-x", `${(px * 100).toFixed(1)}%`);
  target.style.setProperty("--glare-y", `${(py * 100).toFixed(1)}%`);
  target.style.setProperty("--glare-op", "1");
}

export function initTilt3d() {
  if (initialized || typeof document === "undefined") return;
  initialized = true;

  document.addEventListener("pointermove", (event) => {
    pendingEvent = event;
    if (!rafPending) {
      rafPending = true;
      requestAnimationFrame(applyPointerTilt);
    }
  }, { passive: true });

  document.addEventListener("pointerleave", () => {
    if (activeElement) {
      resetElement(activeElement);
      activeElement = null;
    }
  });

  window.addEventListener("scroll", () => {
    if (activeElement) {
      resetElement(activeElement);
      activeElement = null;
    }
  }, { passive: true });

  window.addEventListener("blur", () => {
    if (activeElement) {
      resetElement(activeElement);
      activeElement = null;
    }
  });
}

export function refreshTilt3d(root = document) {
  if (!root) return;
  root.querySelectorAll(ALL_SELECTORS).forEach((el) => {
    el.classList.add("tilt-3d");
  });
}
