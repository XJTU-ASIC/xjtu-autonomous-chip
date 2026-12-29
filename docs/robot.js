/* 双臂移动机器人的俯视图画法，首屏背景（field.js）和研究方向插图（scenes.js）共用。长度单位为“格”。 */
window.RobotArt = (() => {
  const INK = "#13202b";
  const PATH = "#1746d1";
  const OBJECT = "#e8511f";
  const FREE = "#f8fafb";
  const UNKNOWN = "#d6dce0";
  const LINK = 2.7;
  const REACH = 6.2;

  // 双手相对机身的位置：x 向前，y 向两侧
  const hands = {
    REACH,
    REST: { x: 3.1, y: 1.5 },
    CARRY: { x: 4.2, y: 1.6 },
    OPEN: { x: 5.9, y: 2.4 },
    GRASP: { x: REACH, y: 1.6 },
  };

  const ease = (k) => (k < 0 ? 0 : k > 1 ? 1 : k * k * (3 - 2 * k));
  const mix = (a, b, k) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });

  function box(g, cell, px, py, angle = 0) {
    const s = 1.5 * cell;
    g.save();
    g.translate(px, py);
    g.rotate(angle);
    g.fillStyle = OBJECT;
    g.fillRect(-s, -s, s * 2, s * 2);
    g.strokeStyle = "rgba(255,255,255,.75)";
    g.lineWidth = Math.max(1, cell * 0.16);
    g.beginPath();
    g.moveTo(0, -s);
    g.lineTo(0, s);
    g.stroke();
    g.restore();
  }

  // 两连杆逆运动学：由手的位置求肘部，肘部始终朝外
  function arm(g, cell, side, hand) {
    const shoulder = { x: 1, y: side * 2 };
    const tip = { x: hand.x, y: side * hand.y };
    const dx = tip.x - shoulder.x;
    const dy = tip.y - shoulder.y;
    const d = Math.min(LINK * 2 - 0.01, Math.max(0.4, Math.hypot(dx, dy)));
    const a = Math.atan2(dy, dx) + side * Math.acos(d / (2 * LINK));
    const elbow = { x: shoulder.x + Math.cos(a) * LINK, y: shoulder.y + Math.sin(a) * LINK };
    g.lineCap = "round";
    g.lineJoin = "round";
    for (const [color, width] of [["#fff", 1.5], [PATH, 0.95]]) {
      g.strokeStyle = color;
      g.lineWidth = width * cell;
      g.beginPath();
      g.moveTo(shoulder.x * cell, shoulder.y * cell);
      g.lineTo(elbow.x * cell, elbow.y * cell);
      g.lineTo(tip.x * cell, tip.y * cell);
      g.stroke();
    }
    g.fillStyle = "#fff";
    for (const p of [shoulder, elbow]) {
      g.beginPath();
      g.arc(p.x * cell, p.y * cell, cell * 0.26, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = INK;
    g.fillRect((tip.x - 0.8) * cell, (tip.y - 0.28) * cell, cell * 1.6, cell * 0.56);
  }

  function robot(g, cell, px, py, heading, hand) {
    g.save();
    g.translate(px, py);
    g.rotate(heading);
    g.fillStyle = INK;
    for (const x of [-2, 1.1]) {
      for (const y of [-2.75, 2.05]) g.fillRect(x * cell, y * cell, cell * 1.3, cell * 0.7);
    }
    g.beginPath();
    g.roundRect(-2.7 * cell, -2.3 * cell, 5.4 * cell, 4.6 * cell, cell * 0.9);
    g.fillStyle = "#fff";
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = Math.max(1.5, cell * 0.24);
    g.stroke();
    arm(g, cell, -1, hand);
    arm(g, cell, 1, hand);
    g.fillStyle = INK;
    g.beginPath();
    g.arc(0.1 * cell, 0, cell * 1.15, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#fff";
    g.fillRect(0.55 * cell, -0.55 * cell, cell * 0.4, cell * 1.1);
    g.restore();
  }

  return { INK, PATH, OBJECT, FREE, UNKNOWN, hands, ease, mix, box, robot };
})();
