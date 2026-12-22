(() => {
  const layer = document.getElementById("point-cloud");
  const toggle = document.getElementById("point-cloud-toggle");
  if (!layer || !toggle) return;

  const sides = Array.from(layer.querySelectorAll("canvas"), (canvas) => ({
    canvas,
    ctx: canvas.getContext("2d"),
  }));
  if (sides.some((side) => !side.ctx)) return;

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const root = document.documentElement;
  const pointer = { x: 0, y: 0, targetX: 0, targetY: 0, strength: 0, active: false };
  const { sin, cos, exp, sqrt, PI } = Math;
  const particles = Array.from({ length: 90 }, () => ({
    position: Math.random(),
    phase: Math.random() * 2 * PI,
    radius: 0.5 + Math.random() * 0.95,
  }));
  let width, height, spacing, rows;
  let time = 1.8;
  let lastFrame = 0;
  let frame;
  let paused = reducedMotion.matches;

  // Use the same coordinate system on both sides without allocating a screen-sized bitmap.
  function resize() {
    width = layer.clientWidth;
    height = layer.clientHeight;
    const gutter = Math.max(0, layer.closest('[role="main"]').getBoundingClientRect().left);
    // Pass lengths to CSS directly: the site's minifier strips spaces around "+" in calc().
    const fadeWidth = Math.min(110, Math.max(60, width * 0.08));
    layer.style.setProperty("--strip-width", Math.round(gutter + fadeWidth) + "px");
    layer.style.setProperty("--fade-start", gutter * 0.4 + "px");
    layer.style.setProperty("--fade-middle", gutter * 0.7 + "px");
    layer.style.setProperty("--text-edge", gutter + 15 + "px");
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    spacing = Math.min(9, Math.max(5, width / 190));
    rows = Math.min(80, Math.max(42, Math.round(height / 11)));

    for (const { canvas, ctx } of sides) {
      canvas.width = Math.round(canvas.clientWidth * scale);
      canvas.height = Math.round(height * scale);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
    }
    updateColors();
  }

  function updateColors() {
    const dark = root.dataset.theme === "dark";
    const palette = dark ? ["#a69afa", "#6bebff", "#479bff", "#c685fc", "#45e0ff"] : ["#8e55e4", "#166de4", "#009cac", "#6057dc", "#b852ce"];
    sides.forEach((side, index) => {
      const { canvas, ctx } = side;
      const left = index === 0;
      side.start = left ? 0 : width - canvas.clientWidth;
      side.end = side.start + canvas.clientWidth;
      side.ink = ctx.createLinearGradient(-side.start, height * 0.05, width * 0.18 - side.start, height * 0.88);
      palette.forEach((color, i) => side.ink.addColorStop(i / (palette.length - 1), color));
      const x = width * (left ? 0.03 : 0.97) - side.start;
      const y = height * (left ? 0.4 : 0.61);
      const tint = left ? (dark ? "25,122,224" : "130,183,255") : dark ? "131,71,251" : "177,128,251";
      side.glow = ctx.createRadialGradient(x, y, 0, x, y, height * 0.52);
      side.glow.addColorStop(0, "rgba(" + tint + ",0.21)");
      side.glow.addColorStop(1, "rgba(" + tint + ",0)");
    });
    draw();
  }

  function draw() {
    const phase = 0.72 * sin(time * 0.46) + time * 0.24;
    const drift = 0.045 * sin(time * 0.41) - time * 0.31;
    for (const { ctx, start, end, ink, glow } of sides) {
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, end - start, height);
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, end - start, height);
      ctx.strokeStyle = ctx.fillStyle = ink;
      ctx.lineWidth = 0.72;

      for (let row = 0; row < rows; row++) {
        // The near rows have larger, more widely spaced points.
        const depth = row / (rows - 1);
        const step = spacing * (0.75 + depth * 0.6);
        const center = width / 2 + 6 * cos(7 * depth + time * 0.35);
        const first = center + Math.floor((start - center) / step) * step;
        const dots = new Path2D();
        ctx.beginPath();
        for (let x = first; x <= end + step; x += step) {
          const u = x / width;
          const a = 8.8 * u + 6.1 * depth + phase;
          const b = 16.4 * u - 4.2 * depth + drift;
          const ridge = -0.142 * sin(a) - 0.086 * cos(b) + 0.047 * sin(a * 1.45 + depth * 3 + time * 0.32);
          let y = height * (0.226 + depth * 0.71 + ridge + 0.064 * cos(13 * u + time * 0.42));

          // Lift the surface around the pointer, then let the ripples decay.
          if (pointer.strength > 0.001) {
            const distance2 = (x - pointer.x) ** 2 + (y - pointer.y) ** 2;
            if (distance2 < 90000) {
              y += pointer.strength * exp(-distance2 / 13600) * (-36 + 11 * cos(0.067 * sqrt(distance2) - time * 2.6));
            }
          }
          const radius = 0.52 + depth * 0.77 + 0.12 * sin(time + x * 0.03);
          ctx.lineTo(x - start, y);
          dots.moveTo(x - start + radius, y);
          dots.arc(x - start, y, radius, 0, 2 * PI);
        }
        ctx.globalAlpha = 0.075 + depth * 0.155;
        ctx.stroke();
        ctx.globalAlpha = 0.44 + 0.43 * depth;
        ctx.fill(dots);
      }

      for (const particle of particles) {
        const x = particle.position * width;
        if (x < start || x > end) continue;
        const y = height * (0.53 + 0.41 * cos(particle.phase + time * 0.1) + 0.04 * sin(particle.position * 12 + time * 0.2));
        ctx.globalAlpha = 0.42 + 0.28 * sin(time + particle.phase);
        ctx.beginPath();
        ctx.arc(x - start, y, particle.radius, 0, 2 * PI);
        ctx.fill();
      }
    }
  }

  function animate(now) {
    frame = requestAnimationFrame(animate);
    const elapsed = now - lastFrame;
    if (elapsed < (width < 768 ? 50 : 33) - 0.5) return;
    lastFrame = now;
    time += Math.min(elapsed, 64) / 1000;
    pointer.strength += ((pointer.active ? 1 : 0) - pointer.strength) * 0.16;
    pointer.x += (pointer.targetX - pointer.x) * 0.24;
    pointer.y += (pointer.targetY - pointer.y) * 0.24;
    draw();
  }

  function updateMotion() {
    cancelAnimationFrame(frame);
    if (!paused && !document.hidden) frame = requestAnimationFrame(animate);
    toggle.title = paused ? "Play background animation" : "Pause background animation";
    toggle.setAttribute("aria-label", toggle.title);
    toggle.querySelector("path").setAttribute("d", paused ? "M3 1l11 7L3 15z" : "M4 2h3v12H4zm5 0h3v12H9z");
  }

  function trackPointer(event) {
    if (paused || event.pointerType === "touch") return;
    pointer.targetX = event.clientX;
    pointer.targetY = event.clientY;
    if (pointer.strength < 0.01) {
      pointer.x = event.clientX;
      pointer.y = event.clientY;
    }
    pointer.active = true;
  }
  window.addEventListener("pointermove", trackPointer, { passive: true });
  root.addEventListener("pointerleave", () => {
    pointer.active = false;
  });
  toggle.addEventListener("click", () => {
    paused = !paused;
    updateMotion();
  });
  reducedMotion.addEventListener("change", () => {
    paused = reducedMotion.matches;
    updateMotion();
  });
  document.addEventListener("visibilitychange", updateMotion);
  new MutationObserver(updateColors).observe(root, { attributes: true, attributeFilter: ["data-theme"] });
  window.addEventListener("resize", resize);
  resize();
  updateMotion();
  toggle.parentElement.hidden = false;
})();
