"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { HNode, HuffmanStep, symLabel } from "@/lib/compress";

interface P { node: HNode; x: number; y: number; l?: P; r?: P; }

function layout(n: HNode, d: number, c: { i: number }): P {
  if (n.byte !== undefined) return { node: n, x: c.i++, y: d };
  const l = layout(n.left!, d + 1, c), r = layout(n.right!, d + 1, c);
  return { node: n, x: (l.x + r.x) / 2, y: d, l, r };
}

function findPathIds(n: HNode | undefined, targetByte: number, path: Set<number>): boolean {
  if (!n) return false;
  if (n.byte === targetByte) {
    path.add(n.id);
    return true;
  }
  if (findPathIds(n.left, targetByte, path) || findPathIds(n.right, targetByte, path)) {
    path.add(n.id);
    return true;
  }
  return false;
}

export default function HuffmanTree({
  root,
  richSteps = [],
}: {
  root: HNode;
  richSteps?: HuffmanStep[];
}) {
  const container = useRef<HTMLDivElement>(null);
  const [availableWidth, setAvailableWidth] = useState(0);
  const [stepCursor, setStepCursor] = useState(richSteps.length);
  const [playing, setPlaying] = useState(false);
  const [selectedByte, setSelectedByte] = useState<number | null>(null);
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const drag = useRef<{ active: boolean; sx: number; sy: number; px: number; py: number } | null>(null);

  useEffect(() => {
    setStepCursor(richSteps.length);
    setPlaying(false);
    setSelectedByte(null);
  }, [root, richSteps.length]);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      setStepCursor((cur) => {
        if (cur >= richSteps.length) {
          setPlaying(false);
          return cur;
        }
        return cur + 1;
      });
    }, 850);
    return () => window.clearInterval(timer);
  }, [playing, richSteps.length]);

  const pathIds = useMemo(() => {
    const s = new Set<number>();
    if (selectedByte !== null) findPathIds(root, selectedByte, s);
    return s;
  }, [root, selectedByte]);

  // Visible merged node IDs up to stepCursor (all leaves are always visible; internal nodes appear as merged)
  const visibleMergedIds = useMemo(() => {
    const s = new Set<number>();
    for (let i = 0; i < stepCursor && i < richSteps.length; i++) {
      s.add(richSteps[i].mergedId);
    }
    return s;
  }, [richSteps, stepCursor]);

  const activeStep = stepCursor > 0 && stepCursor <= richSteps.length ? richSteps[stepCursor - 1] : null;

  const counter = { i: 0 };
  const tree = layout(root, 0, counter);
  const GX = availableWidth
    ? Math.max(64, Math.min(150, (availableWidth - 2 * 40) / Math.max(counter.i, 1)))
    : 72;
  const GY = 78, PAD = 40;
  let depth = 0;
  const measure = (p: P) => { depth = Math.max(depth, p.y); p.l && measure(p.l); p.r && measure(p.r); };
  measure(tree);
  const px = (x: number) => PAD + x * GX, py = (y: number) => 30 + y * GY;
  const edges: JSX.Element[] = [], nodes: JSX.Element[] = [];

  const isNodeVisible = (n: HNode) => n.byte !== undefined || richSteps.length === 0 || visibleMergedIds.has(n.id);

  const draw = (p: P) => {
    const cx = px(p.x), cy = py(p.y);
    const parentVis = isNodeVisible(p.node);
    ([[p.l, "0"], [p.r, "1"]] as [P | undefined, string][]).forEach(([c, bit]) => {
      if (!c) return;
      const x2 = px(c.x), y2 = py(c.y);
      const onPath = selectedByte !== null && pathIds.has(p.node.id) && pathIds.has(c.node.id);
      const isActiveMerge =
        activeStep &&
        p.node.id === activeStep.mergedId &&
        (c.node.id === activeStep.leftId || c.node.id === activeStep.rightId);

      edges.push(
        <line
          key={`e${c.node.id}`}
          x1={cx}
          y1={cy}
          x2={x2}
          y2={y2}
          className={
            "t-edge" +
            (!parentVis ? " t-dim" : "") +
            (onPath || isActiveMerge ? " t-hi" : "")
          }
        />,
      );
      edges.push(
        <text
          key={`b${c.node.id}`}
          x={(cx + x2) / 2 + (bit === "0" ? -9 : 9)}
          y={(cy + y2) / 2 + 4}
          className={(bit === "0" ? "t-bit t-bit0" : "t-bit t-bit1") + (!parentVis ? " t-dim" : "")}
        >
          {bit}
        </text>,
      );
      draw(c);
    });

    if (p.node.byte !== undefined) {
      const b = p.node.byte;
      const isSelected = selectedByte === b;
      const isActiveChild = activeStep && (activeStep.leftId === p.node.id || activeStep.rightId === p.node.id);
      nodes.push(
        <g
          key={`n${p.node.id}`}
          className={"t-clickable" + (isSelected || isActiveChild ? " t-node-hi" : "")}
          onClick={() => setSelectedByte((cur) => (cur === b ? null : b))}
        >
          <rect x={cx - 25} y={cy - 22} width={50} height={44} rx={8} className="t-leaf" />
          <text x={cx} y={cy - 2} className="t-sym">{symLabel(b)}</text>
          <text x={cx} y={cy + 14} className="t-freq">{p.node.freq}</text>
        </g>,
      );
    } else {
      const isActiveNode = activeStep && (activeStep.mergedId === p.node.id || activeStep.leftId === p.node.id || activeStep.rightId === p.node.id);
      const onPath = selectedByte !== null && pathIds.has(p.node.id);
      nodes.push(
        <g key={`n${p.node.id}`} className={!parentVis ? "t-dim" : ""}>
          <circle
            cx={cx}
            cy={cy}
            r={19}
            className={"t-node" + (isActiveNode || onPath ? " t-node-hi" : "")}
          />
          <text x={cx} y={cy + 4} className="t-freq">{p.node.freq}</text>
        </g>,
      );
    }
  };
  draw(tree);

  const w = Math.max(counter.i, 1) * GX + PAD, h = depth * GY + 70;

  useEffect(() => {
    const el = container.current;
    if (!el) return;
    const update = () => setAvailableWidth(el.clientWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const rect = el.getBoundingClientRect();
        const cx = e.clientX - rect.left - pan.x / scale;
        const cy = e.clientY - rect.top - pan.y / scale;
        const dir = e.deltaY > 0 ? 0.9 : 1.1;
        const next = Math.min(3, Math.max(0.4, scale * dir));
        const nx = pan.x + (cx * scale - cx * next);
        const ny = pan.y + (cy * scale - cy * next);
        setScale(next);
        setPan({ x: nx, y: ny });
      }
    };

    const onPointerDown = (e: React.PointerEvent | PointerEvent) => {
      if (e.button !== 0) return;
      drag.current = { active: true, sx: e.clientX, sy: e.clientY, px: pan.x, py: pan.y };
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!drag.current?.active) return;
      setPan({ x: drag.current.px + (e.clientX - drag.current.sx), y: drag.current.py + (e.clientY - drag.current.sy) });
    };
    const onPointerUp = () => { if (drag.current) drag.current.active = false; };

    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("pointerdown", onPointerDown);
    el.addEventListener("pointermove", onPointerMove);
    el.addEventListener("pointerup", onPointerUp);
    el.addEventListener("pointercancel", onPointerUp);
    return () => {
      observer.disconnect();
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("pointerdown", onPointerDown);
      el.removeEventListener("pointermove", onPointerMove);
      el.removeEventListener("pointerup", onPointerUp);
      el.removeEventListener("pointercancel", onPointerUp);
    };
  }, []);

  const fitView = () => { setScale(1); setPan({ x: 0, y: 0 }); };

  return (
    <div className="tree-interactive">
      {richSteps.length > 0 && (
        <div className="tree-controls">
          <div className="tree-btns">
            <button
              type="button"
              className="chip"
              onClick={() => {
                if (playing) { setPlaying(false); }
                else {
                  if (stepCursor >= richSteps.length) setStepCursor(0);
                  setPlaying(true);
                }
              }}
            >
              {playing ? "Pause" : stepCursor >= richSteps.length ? "Replay" : "Play"}
            </button>
            <button
              type="button"
              className="chip"
              disabled={stepCursor <= 0}
              onClick={() => { setPlaying(false); setStepCursor((c) => Math.max(0, c - 1)); }}
            >
              Prev
            </button>
            <button
              type="button"
              className="chip"
              disabled={stepCursor >= richSteps.length}
              onClick={() => { setPlaying(false); setStepCursor((c) => Math.min(richSteps.length, c + 1)); }}
            >
              Next
            </button>
            <button
              type="button"
              className="chip"
              disabled={stepCursor === richSteps.length}
              onClick={() => { setPlaying(false); setStepCursor(richSteps.length); }}
            >
              Full tree
            </button>
            <button
              type="button"
              className="chip"
              onClick={fitView}
            >
              Fit view
            </button>
          </div>
          <label className="tree-scrub">
            <span className="lbl">Step {stepCursor} / {richSteps.length}</span>
            <input
              type="range"
              min={0}
              max={richSteps.length}
              value={stepCursor}
              onChange={(e) => { setPlaying(false); setStepCursor(+e.target.value); }}
            />
          </label>
          <span className="lbl tree-status">
            {activeStep ? `Merge ${activeStep.step + 1}: ${activeStep.text}` : stepCursor === 0 ? "Initial leaf frequencies" : "Click any leaf to trace its code path"}
          </span>
        </div>
      )}
      <div className="tree-scroll" ref={container}>
        <svg
          width={w}
          height={h}
          viewBox={`0 0 ${w} ${h}`}
          style={{
            minWidth: `${Math.min(w, 1200)}px`,
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})`,
            transformOrigin: "0 0",
            cursor: drag.current?.active ? "grabbing" : "grab",
            userSelect: drag.current?.active ? "none" : undefined,
          }}
          role="img"
          aria-label="Huffman tree"
        >
          {edges}
          {nodes}
        </svg>
      </div>
    </div>
  );
}
