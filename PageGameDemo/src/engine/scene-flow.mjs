export function startSceneFlow({ outlet, initialState, getScene, templates }) {
  function show(state) {
    const scene = getScene(state);
    const render = templates.get(scene.template);
    if (!render) {
      throw new Error(`未注册场景模板 ${scene.template}`);
    }

    const { content, focusTarget } = render(scene, () => show(scene.next));
    outlet.replaceChildren(content);
    focusTarget.focus();
  }

  show(initialState);
}
