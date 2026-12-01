import React, { useRef, useState } from "react";

// 3x3 Android pattern. Dots are numbered like a phone keypad:
//   1 2 3
//   4 5 6
//   7 8 9
// value = dot order joined with "-", e.g. "1-2-3-6-9". Draw with mouse or finger.
// readOnly: just shows the pattern (used on the repair detail and the printed job card).
export default function PatternLock({ value, onChange, size = 210, readOnly = false }) {
  const seq = parse(value);
  const svgRef = useRef(null);
  const [drawing, setDrawing] = useState(false);
  const [pointer, setPointer] = useState(null);

  const gap = size / 3;
  const pos = (n) => ({ x: ((n - 1) % 3) * gap + gap / 2, y: Math.floor((n - 1) / 3) * gap + gap / 2 });
  const r = Math.max(7, size / 22);

  const dotAt = (clientX, clientY) => {
    const box = svgRef.current.getBoundingClientRect();
    const x = ((clientX - box.left) / box.width) * size;
    const y = ((clientY - box.top) / box.height) * size;
    for (let n = 1; n <= 9; n++) {
      const p = pos(n);
      if (Math.hypot(p.x - x, p.y - y) < gap * 0.33) return { n, x, y };
    }
    return { n: null, x, y };
  };

  // passing over a dot between two picked dots (e.g. 1 -> 3 passes 2) picks it too, as on a phone
  const add = (current, n) => {
    if (!n || current.includes(n)) return current;
    const last = current[current.length - 1];
    const next = [...current];
    if (last) {
      const a = pos(last), b = pos(n);
      const mid = [1, 2, 3, 4, 5, 6, 7, 8, 9].find((m) => {
        const p = pos(m);
        return Math.abs(p.x - (a.x + b.x) / 2) < 1 && Math.abs(p.y - (a.y + b.y) / 2) < 1;
      });
      if (mid && !next.includes(mid)) next.push(mid);
    }
    next.push(n);
    return next;
  };

  const start = (e) => {
    if (readOnly) return;
    e.preventDefault();
    const { n, x, y } = dotAt(e.clientX, e.clientY);
    setDrawing(true);
    setPointer({ x, y });
    onChange(join(n ? [n] : []));
    svgRef.current.setPointerCapture?.(e.pointerId);
  };
  const move = (e) => {
    if (!drawing || readOnly) return;
    const { n, x, y } = dotAt(e.clientX, e.clientY);
    setPointer({ x, y });
    if (n) {
      const next = add(seq, n);
      if (next.length !== seq.length) onChange(join(next));
    }
  };
  const end = () => {
    setDrawing(false);
    setPointer(null);
  };

  const pts = seq.map(pos);
  const lastPt = pts[pts.length - 1];

  return (
    <svg
      ref={svgRef}
      className="pattern"
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={end}
      onPointerLeave={end}
      style={{ cursor: readOnly ? "default" : "crosshair" }}
    >
      {pts.length > 1 && (
        <polyline points={pts.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke="#12a36b" strokeWidth={r * 0.7} strokeLinecap="round" strokeLinejoin="round" opacity="0.85" />
      )}
      {drawing && lastPt && pointer && (
        <line x1={lastPt.x} y1={lastPt.y} x2={pointer.x} y2={pointer.y} stroke="#12a36b" strokeWidth={r * 0.5} strokeLinecap="round" opacity="0.4" />
      )}
      {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => {
        const p = pos(n);
        const order = seq.indexOf(n);
        const on = order >= 0;
        const first = order === 0;
        return (
          <g key={n}>
            <circle cx={p.x} cy={p.y} r={on ? r * 1.45 : r} fill={first ? "#1d6fe0" : on ? "#12a36b" : "#c5cedd"} />
            {on && (
              <text x={p.x} y={p.y + r * 0.45} textAnchor="middle" fontSize={r * 1.25} fontWeight="700" fill="#fff" style={{ pointerEvents: "none" }}>
                {order + 1}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

const parse = (v) =>
  String(v || "")
    .split("-")
    .map((x) => parseInt(x, 10))
    .filter((n) => n >= 1 && n <= 9);
const join = (arr) => arr.join("-");
