/* 三个研究方向的示意动画：双臂上下料、按指令找目标、绕障导航。只在可见时运行。 */
(() => {
  const art = window.RobotArt;
  const canvases = [...document.querySelectorAll("canvas[data-scene]")];
  if (!art || !canvases.length) return;

  const { INK, PATH, OBJECT, FREE, UNKNOWN, hands, ease, mix } = art;
  const TAU = Math.PI * 2;
  const SMALL = 0.72; // 导航场景里的机器人比例，保证双臂能通过门口和通道
  const lerp = (a, b, k) => a + (b - a) * k;
  const span = (t, a, b) => ease((t - a) / (b - a));

  function rect(g, c, x0, y0, x1, y1) {
    g.fillRect(x0 * c, y0 * c, (x1 - x0) * c, (y1 - y0) * c);
  }

  function ring(g, c, x, y, t) {
    g.strokeStyle = OBJECT;
    g.lineWidth = Math.max(1.5, c * 0.2);
    g.beginPath();
    g.arc(x * c, y * c, c * (2.6 + 0.3 * Math.sin(t * 3.2)), 0, TAU);
    g.stroke();
  }

  function trail(g, c, points) {
    g.strokeStyle = PATH;
    g.lineWidth = Math.max(2, c * 0.32);
    g.lineCap = "round";
    g.lineJoin = "round";
    g.beginPath();
    for (const p of points) g.lineTo(p.x * c, p.y * c);
    g.stroke();
  }

  // 折线等距重采样后反复平滑，得到可匀速行驶的曲线
  function curve(points, closed) {
    let dense = [];
    const n = points.length;
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const a = points[i];
      const b = points[(i + 1) % n];
      const steps = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.4));
      for (let k = 0; k < steps; k++) dense.push({ x: lerp(a[0], b[0], k / steps), y: lerp(a[1], b[1], k / steps) });
    }
    if (!closed) dense.push({ x: points[n - 1][0], y: points[n - 1][1] });
    for (let pass = 0; pass < 28; pass++) {
      dense = dense.map((p, i) => {
        if (!closed && (i === 0 || i === dense.length - 1)) return p;
        const a = dense[(i - 1 + dense.length) % dense.length];
        const b = dense[(i + 1) % dense.length];
        return { x: (a.x + 2 * p.x + b.x) / 4, y: (a.y + 2 * p.y + b.y) / 4 };
      });
    }
    return dense;
  }

  const turn = (from, to, max) => {
    const error = Math.atan2(Math.sin(to - from), Math.cos(to - from));
    return from + Math.min(max, Math.max(-max, error));
  };

  /* ---------- 双臂操作：从右侧上料，转身放到左侧输送线 ---------- */

  function manipulation() {
    const cols = 27;
    const rows = 17;
    const cx = cols / 2;
    const cy = rows / 2;
    const LOOP = 8.8;

    function belt(g, c, x0, x1, t) {
      g.fillStyle = UNKNOWN;
      rect(g, c, x0, cy - 2.7, x1, cy + 2.7);
      g.fillStyle = INK;
      rect(g, c, x0, cy - 3.1, x1, cy - 2.7);
      rect(g, c, x0, cy + 2.7, x1, cy + 3.1);
      g.save();
      g.beginPath();
      g.rect(x0 * c, (cy - 2.7) * c, (x1 - x0) * c, 5.4 * c);
      g.clip();
      g.strokeStyle = "rgba(19,32,43,.16)";
      g.lineWidth = Math.max(1, c * 0.12);
      for (let x = x0 - ((t * 1.6) % 1.6); x < x1 + 1.6; x += 1.6) {
        g.beginPath();
        g.moveTo(x * c, (cy - 2.7) * c);
        g.lineTo(x * c, (cy + 2.7) * c);
        g.stroke();
      }
      g.restore();
    }

    return {
      cols,
      rows,
      still: 2.2,
      step() {},
      draw(g, c, time) {
        const t = time % LOOP;
        g.fillStyle = FREE;
        rect(g, c, 0, 0, cols, rows);
        belt(g, c, cx + 4.6, cols, time);
        belt(g, c, 0, cx - 4.6, time);

        let hand = hands.REST;
        if (t < 0.9) hand = mix(hands.REST, hands.OPEN, span(t, 0, 0.9));
        else if (t < 1.4) hand = mix(hands.OPEN, hands.GRASP, span(t, 0.9, 1.3));
        else if (t < 2.4) hand = mix(hands.GRASP, hands.CARRY, span(t, 1.5, 2.4));
        else if (t < 4.1) hand = hands.CARRY;
        else if (t < 5.1) hand = mix(hands.CARRY, hands.GRASP, span(t, 4.1, 5));
        else if (t < 5.5) hand = mix(hands.GRASP, hands.OPEN, span(t, 5.1, 5.5));
        else if (t < 6.3) hand = mix(hands.OPEN, hands.REST, span(t, 5.5, 6.3));
        const heading = -Math.PI * span(t, 2.4, 4.1) - Math.PI * span(t, 6.3, 7.9);

        if (t >= 1.5 && t < 5.1) {
          art.box(g, c, (cx + Math.cos(heading) * hand.x) * c, (cy + Math.sin(heading) * hand.x) * c, heading);
        } else {
          const incoming = t < 1.5 ? 0 : lerp(9.5, 0, Math.min(1, Math.max(0, (t - 5.9) / 2.7)));
          art.box(g, c, (cx + hands.REACH + incoming) * c, cy * c);
          if (t >= 5.1) art.box(g, c, (cx - hands.REACH - Math.max(0, t - 5.6) * 3.4) * c, cy * c);
        }
        art.robot(g, c, cx * c, cy * c, heading, hand);
      },
    };
  }

  /* ---------- 视觉语言导航：判断指令里的地点最可能在哪，再过去找 ---------- */

  function instruction() {
    const cols = 40;
    const rows = 25.2;
    const WALL = 15;
    const rooms = [
      { name: "仓库", y: 4.2 },
      { name: "检测区", y: 12.6 },
      { name: "包装区", y: 21 },
    ];
    const order = [1, 0, 2];
    const home = { x: 5.5, y: 12.6 };
    let index = -1;
    let phase = "read";
    let clock = 0;
    let robot = { x: home.x, y: home.y, heading: 0 };
    let route = [];
    let at = 0;
    let glow = [0, 0, 0];

    const target = () => order[index % order.length];

    function next() {
      index++;
      phase = "read";
      clock = 0;
      const y = rooms[target()].y;
      route = curve([[robot.x, robot.y], [8, lerp(robot.y, y, 0.7)], [11, y], [19, y], [24, y]], false);
      at = 0;
    }
    next();

    function follow(dt, path) {
      at = Math.min(path.length - 1, at + dt * 17);
      const p = path[Math.floor(at)];
      const q = path[Math.min(path.length - 1, Math.floor(at) + 4)];
      robot.x = p.x;
      robot.y = p.y;
      if (q !== p) robot.heading = turn(robot.heading, Math.atan2(q.y - p.y, q.x - p.x), dt * 4);
      return at >= path.length - 1;
    }

    return {
      cols,
      rows,
      still: 3.2,
      step(dt) {
        clock += dt;
        glow = glow.map((v, i) => {
          const want = phase === "read" || phase === "go" ? (i === target() ? 1 : 0.28) : i === target() ? 0.5 : 0;
          return v + (want - v) * Math.min(1, dt * 3);
        });
        if (phase === "read" && clock > 1.8) phase = "go";
        else if (phase === "go" && follow(dt, route)) {
          phase = "found";
          clock = 0;
        } else if (phase === "found" && clock > 1.8) {
          const y = robot.y;
          route = curve([[robot.x, y], [19, y], [11, y], [8, lerp(home.y, y, 0.4)], [home.x, home.y]], false);
          at = 0;
          phase = "back";
        } else if (phase === "back" && follow(dt, route)) next();
      },
      draw(g, c, time) {
        g.fillStyle = FREE;
        rect(g, c, 0, 0, cols, rows);
        rooms.forEach((room, i) => {
          const x = (WALL + 3) * c;
          const y = room.y * c;
          const r = 15 * c;
          const shade = g.createRadialGradient(x, y, 0, x, y, r);
          shade.addColorStop(0, `rgba(23,70,209,${0.34 * glow[i]})`);
          shade.addColorStop(1, "rgba(23,70,209,0)");
          g.fillStyle = shade;
          rect(g, c, WALL, room.y - 4.2, cols, room.y + 4.2);
        });
        g.fillStyle = INK;
        rect(g, c, WALL, 8.05, cols, 8.75);
        rect(g, c, WALL, 16.45, cols, 17.15);
        for (const room of rooms) {
          rect(g, c, WALL, room.y - 4.2, WALL + 0.7, room.y - 3.4);
          rect(g, c, WALL, room.y + 3.4, WALL + 0.7, room.y + 4.2);
        }
        g.fillStyle = "#44535f";
        g.font = `600 ${Math.max(12, c * 1.5)}px "HarmonyOS Sans SC","PingFang SC","Microsoft YaHei",sans-serif`;
        g.textAlign = "right";
        g.textBaseline = "top";
        for (const room of rooms) g.fillText(room.name, (cols - 1) * c, (room.y - 3.2) * c);

        const room = rooms[target()];
        if (phase === "go") trail(g, c, route.slice(Math.floor(at)));
        if (phase !== "back") {
          if (phase !== "read") ring(g, c, 30.2, room.y + 0.6, time);
          art.box(g, c * 0.85, 30.2 * c, (room.y + 0.6) * c);
        }
        art.robot(g, c * SMALL, robot.x * c, robot.y * c, robot.heading, hands.REST);

        if (phase === "read" || phase === "go") {
          const words = `去${room.name}找料箱`;
          const shown = phase === "read" ? words.slice(0, Math.ceil(clock * 7)) : words;
          const size = Math.max(12, c * 1.5);
          g.font = `600 ${size}px "HarmonyOS Sans SC","PingFang SC","Microsoft YaHei",sans-serif`;
          const width = g.measureText(words).width + size * 1.4;
          g.fillStyle = INK;
          g.fillRect(c, c, width, size * 2.1);
          g.fillStyle = "#fff";
          g.textAlign = "left";
          g.textBaseline = "middle";
          g.fillText(shown, c + size * 0.7, c + size * 1.08);
        }
      },
    };
  }

  /* ---------- 移动导航：激光感知障碍，沿规划路线绕行 ---------- */

  function navigation() {
    const cols = 40;
    const rows = 25.2;
    const blocks = [
      [9.6, 9.4, 16.4, 15.8],
      [24.6, 9.4, 31.2, 15.8],
      [0, 0, 40, 0.7],
      [0, 24.5, 40, 25.2],
      [0, 0, 0.7, 25.2],
      [39.3, 0, 40, 25.2],
    ];
    const loop = curve(
      [[5, 12.6], [5, 5], [13, 4.8], [20.5, 5], [20.5, 20.2], [28, 20.4], [35.3, 20.2], [35.3, 5], [28, 4.8], [20.5, 5], [20.5, 20.2], [13, 20.4], [5, 20.2]],
      true
    );
    let at = 0;
    let heading = -Math.PI / 2;

    function cast(x, y, dx, dy) {
      let best = 13;
      let hit = false;
      for (const [x0, y0, x1, y1] of blocks) {
        const tx = [(x0 - x) / dx, (x1 - x) / dx];
        const ty = [(y0 - y) / dy, (y1 - y) / dy];
        const near = Math.max(Math.min(...tx), Math.min(...ty));
        const far = Math.min(Math.max(...tx), Math.max(...ty));
        if (near > 0 && near <= far && near < best) {
          best = near;
          hit = true;
        }
      }
      return [x + dx * best, y + dy * best, hit];
    }

    return {
      cols,
      rows,
      still: 3.4,
      step(dt) {
        at = (at + dt * 18) % loop.length;
        const p = loop[Math.floor(at)];
        const q = loop[(Math.floor(at) + 5) % loop.length];
        heading = turn(heading, Math.atan2(q.y - p.y, q.x - p.x), dt * 4);
      },
      draw(g, c) {
        const i = Math.floor(at);
        const p = loop[i];
        g.fillStyle = FREE;
        rect(g, c, 0, 0, cols, rows);
        const hits = [];
        g.beginPath();
        for (let k = 0; k < 160; k++) {
          const a = (k / 160) * TAU + 0.003;
          const [x, y, hit] = cast(p.x, p.y, Math.cos(a), Math.sin(a));
          g.lineTo(x * c, y * c);
          if (hit) hits.push(x, y);
        }
        g.closePath();
        g.fillStyle = "rgba(23,70,209,.11)";
        g.fill();
        g.fillStyle = INK;
        for (const b of blocks) rect(g, c, ...b);
        g.fillStyle = UNKNOWN;
        for (const b of blocks.slice(0, 2)) rect(g, c, b[0] + 0.7, b[1] + 0.7, b[2] - 0.7, b[3] - 0.7);
        g.fillStyle = PATH;
        const dot = Math.max(1.6, c * 0.34);
        for (let k = 0; k < hits.length; k += 2) g.fillRect(hits[k] * c - dot / 2, hits[k + 1] * c - dot / 2, dot, dot);
        const ahead = [];
        for (let k = 0; k < 70; k++) ahead.push(loop[(i + k) % loop.length]);
        trail(g, c, ahead);
        const end = ahead[ahead.length - 1];
        g.fillStyle = OBJECT;
        g.beginPath();
        g.arc(end.x * c, end.y * c, c * 0.65, 0, TAU);
        g.fill();
        art.robot(g, c * SMALL, p.x * c, p.y * c, heading, hands.REST);
      },
    };
  }

  /* ---------- 运行 ---------- */

  const makers = { arm: manipulation, vln: instruction, nav: navigation };
  const scenes = canvases.map((canvas) => ({
    canvas,
    g: canvas.getContext("2d"),
    model: makers[canvas.dataset.scene](),
    time: 0,
    visible: false,
  }));

  function size(scene) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = scene.canvas.clientWidth;
    scene.cell = width / scene.model.cols;
    scene.canvas.width = Math.round(width * dpr);
    scene.canvas.height = Math.round(scene.model.rows * scene.cell * dpr);
    scene.g.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function advance(scene, dt) {
    scene.time += dt;
    scene.model.step(dt);
  }

  const paint = (scene) => scene.model.draw(scene.g, scene.cell, scene.time);

  let running = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let frame = 0;
  let last = 0;

  function tick(now) {
    const dt = Math.min(Math.max(0, now - last) / 1000, 0.05);
    last = now;
    for (const scene of scenes) {
      if (!scene.visible) continue;
      advance(scene, dt);
      paint(scene);
    }
    frame = requestAnimationFrame(tick);
  }

  function update() {
    cancelAnimationFrame(frame);
    frame = 0;
    if (running && scenes.some((scene) => scene.visible)) {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    }
  }

  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) scenes.find((scene) => scene.canvas === entry.target).visible = entry.isIntersecting;
    update();
  });

  for (const scene of scenes) {
    size(scene);
    for (let i = 0; i < scene.model.still * 60; i++) advance(scene, 1 / 60);
    paint(scene);
    observer.observe(scene.canvas);
  }

  document.addEventListener("motionchange", (event) => {
    running = event.detail;
    update();
  });

  let timer = 0;
  window.addEventListener("resize", () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      for (const scene of scenes) {
        size(scene);
        paint(scene);
      }
    }, 160);
  });
})();
