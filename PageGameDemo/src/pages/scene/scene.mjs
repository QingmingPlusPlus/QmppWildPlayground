import { getNickname } from "../../common/session.mjs";
import { startGame } from "../../game/game.mjs";

if (getNickname()) {
  const exitLink = document.querySelector(".game-view .exit-btn");

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || event.defaultPrevented) return;

    event.preventDefault();
    exitLink.click();
  });

  startGame({
    canvas: document.getElementById("game-canvas"),
    outlet: document.getElementById("scene-outlet"),
  });
} else {
  window.location.replace("./login.html");
}
