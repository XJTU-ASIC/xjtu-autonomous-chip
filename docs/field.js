/*
 * 动态背景：一台双臂移动机器人在未知平面图里取送料箱。
 * 地图由模拟激光逐步扫描得到，路线用 A* 实时重规划，双臂用两连杆逆运动学求解。
 * 仅为示意仿真，不代表团队真实系统的数据。
 */
(() => {
  const canvas = document.getElementById("field");
  const stage = document.querySelector(".hero-stage");
  if (!canvas || !stage || !canvas.getContext) return;

  const ctx = canvas.getContext("2d");
  const mapCanvas = document.createElement("canvas");
  const mapCtx = mapCanvas.getContext("2d");
  const instruction = document.getElementById("instruction");
  const toggle = document.getElementById("motion-toggle");
  const chips = [...document.querySelectorAll("[data-phase]")];
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  const INK = [19, 32, 43];
  const FREE = [248, 250, 251];
  const PATH = "#1746d1";
  const OBJECT = "#e8511f";
  const INK_CSS = "#13202b";

  // 长度单位均为“格”
  const BODY = 3.6;
  const DOOR = 11;
  const SPEED = 9;
  const DOCK = 4.6;
  const REACH = 6.2;
  const LINK = 2.7;
  const MEMORY = 80;

  const HAND_REST = { x: 3.1, y: 1.5 };
  const HAND_CARRY = { x: 4.2, y: 1.6 };
  const HAND_OPEN = { x: 5.9, y: 2.4 };
  const HAND_GRASP = { x: REACH, y: 1.6 };

  const ORDER = [["B", "A"], ["C", "D"], ["A", "C"], ["D", "B"]];

  let W, H, cell, ox, oy, cols, rows;
  let truth, known, shade, seenAt, clearance, image;
  let stations, boxes, robot, path, rays, range;
  let task, taskIndex, phase, phaseTime, time, replanIn, dirty;

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const ease = (k) => (k < 0 ? 0 : k > 1 ? 1 : k * k * (3 - 2 * k));
  const mix = (a, b, k) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });

  /* ---------- 平面图 ---------- */

  function fill(x0, y0, x1, y1) {
    for (let y = Math.max(0, y0); y <= Math.min(rows - 1, y1); y++) {
      for (let x = Math.max(0, x0); x <= Math.min(cols - 1, x1); x++) truth[y * cols + x] = 1;
    }
  }

  function wall(horizontal, at, from, to, door) {
    const span = horizontal ? cols : rows;
    const line = Math.round(at * (horizontal ? rows : cols));
    const gap = door === undefined ? -1e6 : Math.round(door * span);
    for (let i = Math.round(from * span); i <= Math.round(to * span); i++) {
      if (Math.abs(i - gap) <= DOOR / 2) continue;
      if (horizontal) fill(i, line, i, line);
      else fill(line, i, line, i);
    }
  }

  function station(name, u, v, heading) {
    const nx = Math.round(Math.cos(heading));
    const ny = Math.round(Math.sin(heading));
    const cx = Math.round(u * cols);
    const cy = Math.round(v * rows);
    const depth = 5;
    const half = 6;
    let edge;
    if (nx) {
      const x1 = cols - 2;
      fill(x1 - depth + 1, cy - half, x1, cy + half);
      edge = { x: x1 - depth + 1, y: cy + 0.5 };
    } else if (ny > 0) {
      const y1 = rows - 2;
      fill(cx - half, y1 - depth + 1, cx + half, y1);
      edge = { x: cx + 0.5, y: y1 - depth + 1 };
    } else {
      fill(cx - half, 1, cx + half, depth);
      edge = { x: cx + 0.5, y: depth + 1 };
    }
    const dock = { x: edge.x - nx * DOCK, y: edge.y - ny * DOCK };
    return {
      name,
      heading,
      dock,
      box: { x: dock.x + nx * REACH, y: dock.y + ny * REACH },
      label: { x: edge.x + nx * 2.5 + ny * 4.2, y: edge.y + ny * 2.5 + nx * 4.2 },
    };
  }

  function build() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = document.documentElement.clientWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const rect = stage.getBoundingClientRect();
    ox = rect.left;
    oy = rect.top + window.scrollY;
    const w = rect.width;
    const h = Math.max(260, Math.min(rect.height, H - oy));
    cell = clamp(Math.min(w / 100, h / 78), 5.4, 10);
    cols = Math.ceil(w / cell) + 1;
    rows = Math.ceil(h / cell);

    truth = new Uint8Array(cols * rows);
    known = new Uint8Array(cols * rows);
    shade = new Float32Array(cols * rows);
    seenAt = new Float32Array(cols * rows);
    clearance = new Float32Array(cols * rows);
    mapCanvas.width = cols;
    mapCanvas.height = rows;
    image = mapCtx.createImageData(cols, rows);

    fill(0, 0, cols - 1, 0);
    fill(0, rows - 1, cols - 1, rows - 1);
    fill(0, 0, 0, rows - 1);
    fill(cols - 1, 0, cols - 1, rows - 1);

    wall(true, 0.37, 0, 0.42, 0.29);
    wall(false, 0.42, 0, 0.37);
    wall(false, 0.62, 0, 0.4, 0.27);
    wall(true, 0.4, 0.62, 1);
    wall(true, 0.66, 0, 0.55, 0.16);
    wall(false, 0.55, 0.66, 1);
    wall(true, 0.62, 0.8, 1);

    const px = Math.round(0.68 * cols);
    const py = Math.round(0.56 * rows);
    if (cols > 80) {
      fill(px, py - 2, px + 3, py + 3);
      fill(Math.round(0.24 * cols), Math.round(0.5 * rows), Math.round(0.24 * cols) + 7, Math.round(0.5 * rows) + 2);
    }

    stations = {
      A: station("A", 0.17, 0, -Math.PI / 2),
      B: station("B", 1, 0.2, 0),
      C: station("C", 0.38, 1, Math.PI / 2),
      D: station("D", 1, 0.82, 0),
    };
    boxes = [
      { at: "B", pos: { ...stations.B.box }, angle: 0 },
      { at: "C", pos: { ...stations.C.box }, angle: 0 },
    ];
    robot = { x: 0.5 * cols, y: 0.5 * rows, heading: 0, speed: 0, hand: { ...HAND_REST }, held: null };
    range = clamp(cols * 0.27, 17, 30);
    path = [];
    rays = [];
    time = 0;
    taskIndex = -1;
    replanIn = 0;
    dirty = true;
    nextTask();
  }

  /* ---------- 感知 ---------- */

  function scan() {
    const count = 260;
    rays.length = 0;
    for (let r = 0; r < count; r++) {
      const a = (r / count) * Math.PI * 2;
      const dx = Math.cos(a) * 0.5;
      const dy = Math.sin(a) * 0.5;
      let x = robot.x;
      let y = robot.y;
      let hit = false;
      for (let s = 0; s < range * 2; s++) {
        x += dx;
        y += dy;
        const cx = x | 0;
        const cy = y | 0;
        if (cx < 0 || cy < 0 || cx >= cols || cy >= rows) break;
        const i = cy * cols + cx;
        seenAt[i] = time;
        if (truth[i]) {
          if (known[i] !== 2) dirty = true;
          known[i] = 2;
          hit = true;
          break;
        }
        known[i] = 1;
      }
      rays.push(x, y, hit);
    }
  }

  function remember(dt) {
    const data = image.data;
    for (let i = 0; i < known.length; i++) {
      if (known[i] && time - seenAt[i] > MEMORY) known[i] = 0;
      const goal = known[i] ? 1 : 0;
      if (goal) shade[i] = Math.min(1, shade[i] + dt * 2.6);
      else shade[i] = Math.max(0, shade[i] - dt * 0.5);
      const o = i * 4;
      if (goal) {
        const c = known[i] === 2 ? INK : FREE;
        data[o] = c[0];
        data[o + 1] = c[1];
        data[o + 2] = c[2];
      }
      data[o + 3] = shade[i] * 255;
    }
  }

  /* ---------- 规划 ---------- */

  function measureClearance() {
    const D = Math.SQRT2;
    const c = clearance;
    for (let i = 0; i < c.length; i++) c[i] = known[i] === 2 ? 0 : 99;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const i = y * cols + x;
        if (x) c[i] = Math.min(c[i], c[i - 1] + 1);
        if (y) {
          c[i] = Math.min(c[i], c[i - cols] + 1);
          if (x) c[i] = Math.min(c[i], c[i - cols - 1] + D);
          if (x < cols - 1) c[i] = Math.min(c[i], c[i - cols + 1] + D);
        }
      }
    }
    for (let y = rows - 1; y >= 0; y--) {
      for (let x = cols - 1; x >= 0; x--) {
        const i = y * cols + x;
        if (x < cols - 1) c[i] = Math.min(c[i], c[i + 1] + 1);
        if (y < rows - 1) {
          c[i] = Math.min(c[i], c[i + cols] + 1);
          if (x < cols - 1) c[i] = Math.min(c[i], c[i + cols + 1] + D);
          if (x) c[i] = Math.min(c[i], c[i + cols - 1] + D);
        }
      }
    }
  }

  function plan(goal) {
    measureClearance();
    const n = cols * rows;
    const cost = new Float32Array(n).fill(Infinity);
    const from = new Int32Array(n).fill(-1);
    const done = new Uint8Array(n);
    const gx = clamp(goal.x | 0, 1, cols - 2);
    const gy = clamp(goal.y | 0, 1, rows - 2);
    const start = clamp(robot.y | 0, 1, rows - 2) * cols + clamp(robot.x | 0, 1, cols - 2);
    const end = gy * cols + gx;
    const heap = [];
    const push = (f, i) => {
      let k = heap.length;
      heap.push([f, i]);
      while (k) {
        const p = (k - 1) >> 1;
        if (heap[p][0] <= heap[k][0]) break;
        [heap[p], heap[k]] = [heap[k], heap[p]];
        k = p;
      }
    };
    const pop = () => {
      const top = heap[0];
      const last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        let k = 0;
        for (;;) {
          const l = 2 * k + 1;
          const r = l + 1;
          let m = k;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
          if (m === k) break;
          [heap[m], heap[k]] = [heap[k], heap[m]];
          k = m;
        }
      }
      return top[1];
    };
    cost[start] = 0;
    push(0, start);
    while (heap.length) {
      const i = pop();
      if (i === end) break;
      if (done[i]) continue;
      done[i] = 1;
      const x = i % cols;
      const y = (i / cols) | 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 1 || ny < 1 || nx >= cols - 1 || ny >= rows - 1) continue;
          const j = ny * cols + nx;
          const free = clearance[j];
          const nearStart = Math.hypot(nx - robot.x, ny - robot.y) < 6;
          if (free < (nearStart ? 1.5 : BODY)) continue;
          const margin = Math.max(0, BODY + 3.5 - free) / 3.5;
          const g = cost[i] + Math.hypot(dx, dy) * (1 + margin * 5);
          if (g < cost[j]) {
            cost[j] = g;
            from[j] = i;
            push(g + Math.hypot(nx - gx, ny - gy), j);
          }
        }
      }
    }
    if (from[end] < 0 && end !== start) return false;
    let route = [];
    for (let i = end; i >= 0; i = from[i]) route.push({ x: (i % cols) + 0.5, y: ((i / cols) | 0) + 0.5 });
    route.reverse();
    route[route.length - 1] = { x: goal.x, y: goal.y };
    for (let pass = 0; pass < 6; pass++) {
      route = route.map((p, k) => {
        if (!k || k === route.length - 1) return p;
        const a = route[k - 1];
        const b = route[k + 1];
        return { x: (a.x + p.x * 2 + b.x) / 4, y: (a.y + p.y * 2 + b.y) / 4 };
      });
    }
    path = route;
    return true;
  }

  function drive(goal, dt) {
    replanIn -= dt;
    if (replanIn <= 0 || (dirty && replanIn < 0.8)) {
      if (!plan(goal)) known.fill(0);
      replanIn = 1;
      dirty = false;
    }
    const left = Math.hypot(goal.x - robot.x, goal.y - robot.y);
    if (left < 0.2) {
      robot.x = goal.x;
      robot.y = goal.y;
      robot.speed = 0;
      path = [];
      return true;
    }
    let near = 0;
    let best = Infinity;
    path.forEach((p, k) => {
      const d = Math.hypot(p.x - robot.x, p.y - robot.y);
      if (d < best) {
        best = d;
        near = k;
      }
    });
    path = path.slice(near);
    let target = goal;
    for (const p of path) {
      target = p;
      if (Math.hypot(p.x - robot.x, p.y - robot.y) > 3.2) break;
    }
    const dx = target.x - robot.x;
    const dy = target.y - robot.y;
    const d = Math.hypot(dx, dy) || 1;
    const error = wrap(Math.atan2(dy, dx) - robot.heading);
    if (left > 3) robot.heading = wrap(robot.heading + clamp(error, -3 * dt, 3 * dt));
    let want = Math.min(SPEED, 1 + left * 1.7);
    if (left > 3) want *= Math.max(0.15, Math.cos(error));
    robot.speed += clamp(want - robot.speed, -26 * dt, 11 * dt);
    const move = Math.min(robot.speed * dt, d);
    robot.x += (dx / d) * move;
    robot.y += (dy / d) * move;
    return false;
  }

  /* ---------- 任务流程 ---------- */

  function setPhase(name) {
    phase = name;
    phaseTime = 0;
    const active = name === "listen" || name === "seek" ? "vln" : name === "carry" ? "nav" : "arm";
    chips.forEach((chip) => chip.classList.toggle("is-active", chip.dataset.phase === active));
  }

  function nextTask() {
    taskIndex = (taskIndex + 1) % ORDER.length;
    const [from, to] = ORDER[taskIndex];
    task = { from: stations[from], to: stations[to], box: boxes.find((b) => b.at === from) };
    if (instruction) instruction.textContent = `去 ${from} 工位取料箱，送到 ${to} 工位`;
    replanIn = 0;
    setPhase("listen");
  }

  function face(heading, dt) {
    const error = wrap(heading - robot.heading);
    robot.heading = wrap(robot.heading + clamp(error, -2.8 * dt, 2.8 * dt));
    return Math.abs(error) < 0.01;
  }

  function hold(k, from, to) {
    robot.hand = mix(from, to, ease(k));
  }

  function step(dt) {
    time += dt;
    phaseTime += dt;
    scan();
    const t = phaseTime;
    switch (phase) {
      case "listen":
        if (t > 1.1) setPhase("seek");
        break;
      case "seek":
        if (drive(task.from.dock, dt)) setPhase("faceObject");
        break;
      case "faceObject":
        if (face(task.from.heading, dt)) setPhase("reach");
        break;
      case "reach":
        hold(t / 0.9, HAND_REST, HAND_OPEN);
        if (t > 0.9) setPhase("grasp");
        break;
      case "grasp":
        hold(t / 0.45, HAND_OPEN, HAND_GRASP);
        if (t > 0.6) {
          robot.held = task.box;
          task.box.at = null;
          setPhase("lift");
        }
        break;
      case "lift":
        hold(t / 0.9, HAND_GRASP, HAND_CARRY);
        if (t > 1) {
          replanIn = 0;
          setPhase("carry");
        }
        break;
      case "carry":
        if (drive(task.to.dock, dt)) setPhase("faceGoal");
        break;
      case "faceGoal":
        if (face(task.to.heading, dt)) setPhase("place");
        break;
      case "place":
        hold(t / 0.9, HAND_CARRY, HAND_GRASP);
        if (t > 1.05) {
          robot.held = null;
          task.box.at = task.to.name;
          task.box.pos = { ...task.to.box };
          setPhase("release");
        }
        break;
      case "release":
        hold(t / 0.35, HAND_GRASP, HAND_OPEN);
        if (t > 0.45) setPhase("retract");
        break;
      case "retract":
        hold(t / 0.8, HAND_OPEN, HAND_REST);
        if (t > 1) nextTask();
        break;
    }
    if (robot.held) {
      const c = Math.cos(robot.heading);
      const s = Math.sin(robot.heading);
      robot.held.pos = { x: robot.x + c * robot.hand.x, y: robot.y + s * robot.hand.x };
      robot.held.angle = robot.heading;
    }
    remember(dt);
  }

  /* ---------- 绘制 ---------- */

  const X = (x) => ox + x * cell;
  const Y = (y) => oy + y * cell;

  function drawBox(box) {
    ctx.save();
    ctx.translate(X(box.pos.x), Y(box.pos.y));
    ctx.rotate(box.angle);
    const s = 1.5 * cell;
    ctx.fillStyle = OBJECT;
    ctx.fillRect(-s, -s, s * 2, s * 2);
    ctx.strokeStyle = "rgba(255,255,255,.75)";
    ctx.lineWidth = Math.max(1, cell * 0.16);
    ctx.beginPath();
    ctx.moveTo(0, -s);
    ctx.lineTo(0, s);
    ctx.stroke();
    ctx.restore();
  }

  function drawArm(side) {
    const shoulder = { x: 1, y: side * 2 };
    const hand = { x: robot.hand.x, y: side * robot.hand.y };
    const dx = hand.x - shoulder.x;
    const dy = hand.y - shoulder.y;
    const d = clamp(Math.hypot(dx, dy), 0.4, LINK * 2 - 0.01);
    const a = Math.atan2(dy, dx) + side * Math.acos(d / (2 * LINK));
    const elbow = { x: shoulder.x + Math.cos(a) * LINK, y: shoulder.y + Math.sin(a) * LINK };
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const [color, width] of [["#fff", 1.5], [PATH, 0.95]]) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width * cell;
      ctx.beginPath();
      ctx.moveTo(shoulder.x * cell, shoulder.y * cell);
      ctx.lineTo(elbow.x * cell, elbow.y * cell);
      ctx.lineTo(hand.x * cell, hand.y * cell);
      ctx.stroke();
    }
    ctx.fillStyle = "#fff";
    for (const p of [shoulder, elbow]) {
      ctx.beginPath();
      ctx.arc(p.x * cell, p.y * cell, cell * 0.26, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = INK_CSS;
    ctx.fillRect((hand.x - 0.8) * cell, (hand.y - 0.28) * cell, cell * 1.6, cell * 0.56);
  }

  function drawRobot() {
    ctx.save();
    ctx.translate(X(robot.x), Y(robot.y));
    ctx.rotate(robot.heading);
    ctx.fillStyle = INK_CSS;
    for (const x of [-2, 1.1]) {
      for (const y of [-2.75, 2.05]) ctx.fillRect(x * cell, y * cell, cell * 1.3, cell * 0.7);
    }
    ctx.beginPath();
    ctx.roundRect(-2.7 * cell, -2.3 * cell, 5.4 * cell, 4.6 * cell, cell * 0.9);
    ctx.fillStyle = "#fff";
    ctx.fill();
    ctx.strokeStyle = INK_CSS;
    ctx.lineWidth = Math.max(1.5, cell * 0.24);
    ctx.stroke();
    drawArm(-1);
    drawArm(1);
    ctx.fillStyle = INK_CSS;
    ctx.beginPath();
    ctx.arc(0.1 * cell, 0, cell * 1.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.fillRect(0.55 * cell, -0.55 * cell, cell * 0.4, cell * 1.1);
    ctx.restore();
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    mapCtx.putImageData(image, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(mapCanvas, ox, oy, cols * cell, rows * cell);

    ctx.beginPath();
    for (let i = 0; i < rays.length; i += 3) ctx.lineTo(X(rays[i]), Y(rays[i + 1]));
    ctx.closePath();
    const glow = ctx.createRadialGradient(X(robot.x), Y(robot.y), 0, X(robot.x), Y(robot.y), range * cell);
    glow.addColorStop(0, "rgba(23,70,209,.17)");
    glow.addColorStop(1, "rgba(23,70,209,.05)");
    ctx.fillStyle = glow;
    ctx.fill();
    ctx.fillStyle = PATH;
    const dot = Math.max(1.6, cell * 0.3);
    for (let i = 0; i < rays.length; i += 3) {
      if (rays[i + 2]) ctx.fillRect(X(rays[i]) - dot / 2, Y(rays[i + 1]) - dot / 2, dot, dot);
    }

    ctx.fillStyle = "#4c5b66";
    ctx.font = `600 ${Math.max(12, cell * 1.9)}px "DIN Alternate","Bahnschrift","Segoe UI",sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const s of Object.values(stations)) ctx.fillText(s.name, X(s.label.x), Y(s.label.y));

    if (path.length > 1) {
      ctx.strokeStyle = PATH;
      ctx.lineWidth = Math.max(2, cell * 0.34);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      path.forEach((p) => ctx.lineTo(X(p.x), Y(p.y)));
      ctx.stroke();
    }

    const goal = robot.held ? task.to.box : task.box.at === task.from.name ? task.from.box : null;
    if (goal) {
      const pulse = (Math.sin(time * 3.2) + 1) / 2;
      ctx.strokeStyle = OBJECT;
      ctx.lineWidth = Math.max(1.5, cell * 0.2);
      ctx.beginPath();
      ctx.arc(X(goal.x), Y(goal.y), cell * (2.5 + pulse * 0.6), 0, Math.PI * 2);
      ctx.stroke();
    }

    boxes.forEach(drawBox);
    drawRobot();
  }

  /* ---------- 运行 ---------- */

  let running = !reducedMotion.matches;
  let last = 0;
  let frame = 0;

  function warmUp() {
    // 先在后台推进几秒，首屏就能看到已探索的地图
    for (let i = 0; i < 150; i++) step(1 / 30);
    if (!running) {
      for (let i = 0; i < 1500 && phase !== "lift"; i++) step(1 / 30);
    }
    draw();
  }

  function tick(now) {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    step(dt);
    draw();
    frame = requestAnimationFrame(tick);
  }

  function setRunning(on) {
    running = on;
    cancelAnimationFrame(frame);
    if (toggle) toggle.textContent = on ? "暂停动画" : "播放动画";
    if (on) {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    }
  }

  function start() {
    build();
    warmUp();
    setRunning(running);
  }

  if (toggle) {
    toggle.hidden = false;
    toggle.addEventListener("click", () => setRunning(!running));
  }
  reducedMotion.addEventListener("change", () => setRunning(!reducedMotion.matches));

  let resizeTimer = 0;
  window.addEventListener("resize", () => {
    // 手机地址栏伸缩只会小幅改变高度，不必重建地图
    const sameWidth = document.documentElement.clientWidth === W;
    if (sameWidth && (window.innerHeight === H || (W <= 820 && Math.abs(window.innerHeight - H) < 140))) return;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(start, 160);
  });

  start();
})();
