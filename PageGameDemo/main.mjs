const GAME_HASH = "#game";
const BASE_TITLE = "荒野游乐场";
const GAME_TITLE = `游戏中 · ${BASE_TITLE}`;

const homeView = document.getElementById("home-view");
const gameView = document.getElementById("game-view");
const enterGameBtn = document.getElementById("enter-game");
const exitGameBtn = document.getElementById("exit-game");
const canvas = document.getElementById("game-canvas");
const context = canvas.getContext("2d");

let gameActive = false;
let leavePending = false;
let resizeFrame = 0;

function isGameRoute() {
  return window.location.hash === GAME_HASH;
}

function paintCanvas() {
  if (!gameActive || !context) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.max(1, Math.round(canvas.clientWidth * dpr));
  const height = Math.max(1, Math.round(canvas.clientHeight * dpr));

  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }

  context.fillStyle = "#000000";
  context.fillRect(0, 0, width, height);
}

function schedulePaint() {
  if (resizeFrame) return;
  resizeFrame = window.requestAnimationFrame(() => {
    resizeFrame = 0;
    paintCanvas();
  });
}

function syncRoute({ focus = false } = {}) {
  gameActive = isGameRoute();
  leavePending = false;

  homeView.hidden = gameActive;
  gameView.hidden = !gameActive;
  document.body.classList.toggle("is-playing", gameActive);
  document.title = gameActive ? GAME_TITLE : BASE_TITLE;

  if (gameActive) {
    paintCanvas();
    schedulePaint();
    if (focus) {
      gameView.focus({ preventScroll: true });
    }
  } else if (focus) {
    enterGameBtn.focus({ preventScroll: true });
  }
}

function navigateToGame() {
  if (isGameRoute()) return;
  window.history.pushState({ view: "game" }, "", GAME_HASH);
  syncRoute({ focus: true });
}

function navigateHome() {
  if (!isGameRoute() || leavePending) return;

  // 由首页进入时直接回退，让浏览器的历史记录与用户预期一致。
  if (window.history.state?.view === "game") {
    leavePending = true;
    window.history.back();
    return;
  }

  window.history.replaceState(
    null,
    "",
    window.location.pathname + window.location.search,
  );
  syncRoute({ focus: true });
}

enterGameBtn.addEventListener("click", navigateToGame);
exitGameBtn.addEventListener("click", navigateHome);

window.addEventListener("popstate", () => syncRoute({ focus: true }));
window.addEventListener("hashchange", () => syncRoute({ focus: true }));

document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || event.defaultPrevented || !gameActive) return;
  event.preventDefault();
  navigateHome();
});

window.addEventListener("resize", schedulePaint);
window.addEventListener("orientationchange", schedulePaint);

if ("ResizeObserver" in window) {
  new ResizeObserver(schedulePaint).observe(gameView);
}

syncRoute();
