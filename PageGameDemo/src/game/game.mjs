import { renderPlaceholder } from "../common/templates/scene-placeholder.mjs";
import { mountCanvas } from "../engine/canvas.mjs";
import { startSceneFlow } from "../engine/scene-flow.mjs";
import { firstStage, getStage } from "./stages.mjs";

const templates = new Map([["placeholder", renderPlaceholder]]);

export function startGame({ canvas, outlet }) {
  mountCanvas(canvas, (context, width, height) => {
    context.fillStyle = "#000";
    context.fillRect(0, 0, width, height);
  });

  startSceneFlow({
    outlet,
    initialState: firstStage,
    getScene: getStage,
    templates,
  });
}
