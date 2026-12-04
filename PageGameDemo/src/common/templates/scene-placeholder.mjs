import markup from "./scene-placeholder.html";

const template = document.createElement("template");
template.innerHTML = markup;

export function renderPlaceholder(scene, advance) {
  const content = template.content.cloneNode(true);
  const title = content.querySelector(".scene-title");
  title.textContent = scene.title;
  content.querySelector(".scene-description").textContent = scene.description;
  content.querySelector(".scene-action-label").textContent = scene.actionLabel;
  content.querySelector(".scene-next").addEventListener("click", advance, { once: true });

  return { content, focusTarget: title };
}
