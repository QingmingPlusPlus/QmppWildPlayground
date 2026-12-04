export function mountCanvas(canvas, draw) {
  const context = canvas.getContext("2d");
  if (!context) return;

  let resizeFrame = 0;

  function paint() {
    resizeFrame = 0;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round(canvas.clientWidth * dpr));
    const height = Math.max(1, Math.round(canvas.clientHeight * dpr));

    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }

    draw(context, width, height);
  }

  function schedulePaint() {
    if (!resizeFrame) {
      resizeFrame = window.requestAnimationFrame(paint);
    }
  }

  window.addEventListener("resize", schedulePaint);
  if ("ResizeObserver" in window) {
    new ResizeObserver(schedulePaint).observe(canvas);
  }

  paint();
}
