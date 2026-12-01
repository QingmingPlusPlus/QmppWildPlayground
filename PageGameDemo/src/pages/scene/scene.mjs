import { getNickname } from "../../common/session.mjs";

function startScene() {
  const gameView = document.getElementById("game-view");
  const canvas = document.getElementById("game-canvas");
  const context = canvas.getContext("2d");
  const exitLink = gameView.querySelector(".exit-btn");
  let resizeFrame = 0;

  function paintCanvas() {
    if (!context) return;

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

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || event.defaultPrevented) return;

    event.preventDefault();
    exitLink.click();
  });

  window.addEventListener("resize", schedulePaint);
  window.addEventListener("orientationchange", schedulePaint);
  if ("ResizeObserver" in window) {
    new ResizeObserver(schedulePaint).observe(gameView);
  }

  document.body.classList.add("is-playing");
  paintCanvas();
  gameView.focus({ preventScroll: true });
}

if (getNickname()) {
  startScene();
} else {
  window.location.replace("./login.html");
}
