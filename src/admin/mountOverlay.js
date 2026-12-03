// Lays an HTML overlay over a Phaser scene's canvas. The overlay is a
// fixed-position box tracking the canvas, holding a stage laid out in game
// coordinates (e.g. 960x540) and CSS-scaled to the canvas' on-screen size,
// so it lines up with what Phaser draws at any window size.
//
// mount(stage) builds the panel and returns its unmount function. Everything
// is torn down when the scene shuts down.
export function mountOverlay(scene, mount) {
  const { width, height } = scene.scale;

  const overlay = document.createElement("div");
  overlay.style.position = "fixed";
  overlay.style.overflow = "hidden";
  overlay.style.zIndex = "10";
  const stage = document.createElement("div");
  stage.style.position = "absolute";
  stage.style.left = "0";
  stage.style.top = "0";
  stage.style.width = `${width}px`;
  stage.style.height = `${height}px`;
  stage.style.transformOrigin = "0 0";
  overlay.appendChild(stage);
  document.body.appendChild(overlay);

  const canvas = scene.game.canvas;
  const place = () => {
    const r = canvas.getBoundingClientRect();
    overlay.style.left = `${r.left}px`;
    overlay.style.top = `${r.top}px`;
    overlay.style.width = `${r.width}px`;
    overlay.style.height = `${r.height}px`;
    stage.style.transform = `scale(${r.width / width}, ${r.height / height})`;
  };
  place();

  // Phaser's FIT scaling updates the canvas after its own resize
  // handling, so re-place on its resize event, on the canvas' size
  // changing, and (a frame late) on window resize/scroll.
  let raf = 0;
  const placeSoon = () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(place);
  };
  scene.scale.on("resize", placeSoon);
  window.addEventListener("resize", placeSoon);
  window.addEventListener("scroll", placeSoon, true);
  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(placeSoon) : null;
  if (ro) ro.observe(canvas);

  const unmount = mount(stage);

  scene.events.once("shutdown", () => {
    unmount();
    cancelAnimationFrame(raf);
    scene.scale.off("resize", placeSoon);
    window.removeEventListener("resize", placeSoon);
    window.removeEventListener("scroll", placeSoon, true);
    if (ro) ro.disconnect();
    overlay.remove();
  });
}
