import React, { useState, useEffect, useRef } from "react";

// NV中心 (C3v点群) 対称操作シミュレーター（esa埋め込み左右2分割レイアウト版）
const OPERATIONS = [
  {
    id: "E",
    symbol: "E",
    name: "恒等操作",
    valid: true,
    desc: "何も動かさない基本操作。すべての原子・双極子が元の位置に重なります。",
  },
  {
    id: "C3_plus",
    symbol: "C₃⁺",
    name: "+120° 回転 ([111]軸)",
    valid: true,
    desc: "N-V軸（[111]方向）まわりに反時計回りで120°回転。C1→C2→C3→C1 と巡回置換されます。",
  },
  {
    id: "C3_minus",
    symbol: "C₃⁻",
    name: "-120° 回転 ([111]軸)",
    valid: true,
    desc: "N-V軸（[111]方向）まわりに時計回りで120°回転。C1→C3→C2→C1 と逆巡回置換されます。",
  },
  {
    id: "sigma_v1",
    symbol: "σᵥ₁",
    name: "鏡映面 1 (N-V-C1面)",
    valid: true,
    desc: "N・V・C1 を含む鏡映面で反転。C1 は動かず、C2 と C3 が入れ替わります。",
  },
  {
    id: "sigma_v2",
    symbol: "σᵥ₂",
    name: "鏡映面 2 (N-V-C2面)",
    valid: true,
    desc: "N・V・C2 を含む鏡映面で反転。C2 は動かず、C3 と C1 が入れ替わります。",
  },
  {
    id: "sigma_v3",
    symbol: "σᵥ₃",
    name: "鏡映面 3 (N-V-C3面)",
    valid: true,
    desc: "N・V・C3 を含む鏡映面で反転。C3 は動かず、C1 と C2 が入れ替わります。",
  },
  {
    id: "inversion",
    symbol: "i (空間反転)",
    name: "空間反転（C3vに不在）",
    valid: false,
    desc: "中心に対する点対称反転。N原子とV空孔の位置・バックボンドが逆転し、元の結晶と一致しません。",
  },
  {
    id: "sigma_h",
    symbol: "σₕ (水平鏡映)",
    name: "水平鏡映（C3vに不在）",
    valid: false,
    desc: "N-V軸に垂直な面での反転。上下が逆さまになり N と V が入れ替わるため対称操作ではありません。",
  },
];

function transformPoint(pt, opId, t, perpField) {
  let { x, y, z } = pt;

  if (perpField && pt.type === "dipole_tip") {
    x += 0.42;
  }

  if (opId === "C3_plus") {
    const ang = ((2 * Math.PI) / 3) * t;
    return {
      x: x * Math.cos(ang) - y * Math.sin(ang),
      y: x * Math.sin(ang) + y * Math.cos(ang),
      z,
    };
  }
  if (opId === "C3_minus") {
    const ang = -((2 * Math.PI) / 3) * t;
    return {
      x: x * Math.cos(ang) - y * Math.sin(ang),
      y: x * Math.sin(ang) + y * Math.cos(ang),
      z,
    };
  }
  if (opId.startsWith("sigma_v")) {
    const idx = opId === "sigma_v1" ? 0 : opId === "sigma_v2" ? 1 : 2;
    const planeAng = Math.PI / 2 + (idx * 2 * Math.PI) / 3;
    const nx = -Math.sin(planeAng);
    const ny = Math.cos(planeAng);
    const dot = x * nx + y * ny;
    const factor = 2 * t;
    return {
      x: x - factor * dot * nx,
      y: y - factor * dot * ny,
      z,
    };
  }
  if (opId === "inversion") {
    const s = 1 - 2 * t;
    return { x: x * s, y: y * s, z: z * s };
  }
  if (opId === "sigma_h") {
    const s = 1 - 2 * t;
    return { x, y, z: z * s };
  }
  return { x, y, z };
}

export default function NVcenterCrystal() {
  const [selectedOp, setSelectedOp] = useState("E");
  const [animProgress, setAnimProgress] = useState(1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [perpField, setPerpField] = useState(false);
  const [showMirrors, setShowMirrors] = useState(true);
  const [showDipole, setShowDipole] = useState(true);
  const [showBackbonds, setShowBackbonds] = useState(true);
  const [infoTab, setInfoTab] = useState("char_table");

  const [camera, setCamera] = useState({ yaw: 0.45, pitch: 0.36, zoom: 1.0 });
  const dragRef = useRef({ active: false, lastX: 0, lastY: 0 });
  const canvasRef = useRef(null);

  const setViewPreset = (view) => {
    if (view === "oblique") setCamera({ yaw: 0.45, pitch: 0.36, zoom: 1.0 });
    else if (view === "top") setCamera({ yaw: 0.0, pitch: Math.PI / 2 - 0.01, zoom: 1.05 });
    else if (view === "side") setCamera({ yaw: 0.0, pitch: 0.02, zoom: 1.0 });
  };

  const triggerOperation = (opId) => {
    setSelectedOp(opId);
    setAnimProgress(0);
    setIsPlaying(true);
  };

  useEffect(() => {
    if (!isPlaying) return;
    let rafId;
    const step = () => {
      setAnimProgress((prev) => {
        const next = prev + 0.022;
        if (next >= 1) {
          setIsPlaying(false);
          return 1;
        }
        return next;
      });
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying]);

  // 3D結晶描画
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    const w = parent.clientWidth;
    const h = parent.clientHeight;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = w * dpr;
    canvas.height = h * dpr;

    const ctx = canvas.getContext("2d");
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    const t = animProgress * animProgress * (3 - 2 * animProgress);
    const cx = w * 0.5;
    const cy = h * 0.54;
    // 左右2分割の狭い幅でも全体が綺麗に収まるスケール
    const scale = Math.min(w * 0.31, h * 0.27) * camera.zoom;

    const project = (p) => {
      const x1 = p.x * Math.cos(camera.yaw) - p.y * Math.sin(camera.yaw);
      const y1 = p.x * Math.sin(camera.yaw) + p.y * Math.cos(camera.yaw);
      const z1 = p.z;

      const y2 = y1 * Math.cos(camera.pitch) - z1 * Math.sin(camera.pitch);
      const z2 = y1 * Math.sin(camera.pitch) + z1 * Math.cos(camera.pitch);

      return {
        sx: cx + x1 * scale,
        sy: cy - z2 * scale,
        depth: y2,
      };
    };

    const d = 1.0;
    const sinTet = Math.sqrt(8 / 9);
    const cosTet = -1 / 3;
    const cAngles = [Math.PI / 2, Math.PI / 2 + (2 * Math.PI) / 3, Math.PI / 2 + (4 * Math.PI) / 3];

    const baseNodes = [
      { id: "V", label: "V", type: "vacancy", x: 0, y: 0, z: 0, r: 11 },
      { id: "N", label: "N", type: "nitrogen", x: 0, y: 0, z: d, r: 13 },
      ...cAngles.map((ang, idx) => ({
        id: `C${idx + 1}`,
        label: `C${idx + 1}`,
        type: "carbon",
        x: d * sinTet * Math.cos(ang),
        y: d * sinTet * Math.sin(ang),
        z: d * cosTet,
        r: 11,
      })),
      ...(showBackbonds
        ? cAngles.map((ang, idx) => ({
            id: `BN${idx + 1}`,
            label: "",
            type: "backbond",
            x: d * sinTet * 0.72 * Math.cos(ang + Math.PI / 3),
            y: d * sinTet * 0.72 * Math.sin(ang + Math.PI / 3),
            z: d - d * cosTet * 0.72,
            r: 6,
          }))
        : []),
    ];

    // 基準面リング
    ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
    ctx.lineWidth = 1;
    [0.95, 1.4].forEach((rad) => {
      ctx.beginPath();
      for (let i = 0; i <= 48; i++) {
        const a = (i / 48) * Math.PI * 2;
        const p = project({ x: rad * Math.cos(a), y: rad * Math.sin(a), z: d * cosTet });
        if (i === 0) ctx.moveTo(p.sx, p.sy);
        else ctx.lineTo(p.sx, p.sy);
      }
      ctx.stroke();
    });

    // 鏡映面 (σv1, σv2, σv3)
    if (showMirrors) {
      cAngles.forEach((ang, idx) => {
        const isHighlighted = selectedOp === `sigma_v${idx + 1}`;
        const ux = Math.cos(ang);
        const uy = Math.sin(ang);
        const rSpan = 1.35;
        const zTop = 1.42;
        const zBot = -0.8;

        const corners = [
          project({ x: ux * rSpan, y: uy * rSpan, z: zTop }),
          project({ x: -ux * rSpan, y: -uy * rSpan, z: zTop }),
          project({ x: -ux * rSpan, y: -uy * rSpan, z: zBot }),
          project({ x: ux * rSpan, y: uy * rSpan, z: zBot }),
        ];

        ctx.beginPath();
        corners.forEach((c, i) => (i === 0 ? ctx.moveTo(c.sx, c.sy) : ctx.lineTo(c.sx, c.sy)));
        ctx.closePath();

        ctx.fillStyle = isHighlighted ? "rgba(56, 189, 248, 0.22)" : "rgba(148, 163, 184, 0.045)";
        ctx.fill();
        ctx.strokeStyle = isHighlighted ? "rgba(56, 189, 248, 0.7)" : "rgba(148, 163, 184, 0.15)";
        ctx.lineWidth = isHighlighted ? 1.5 : 0.8;
        ctx.stroke();
      });
    }

    // 水平鏡映面 σh (選択時)
    if (selectedOp === "sigma_h") {
      ctx.beginPath();
      for (let i = 0; i <= 48; i++) {
        const a = (i / 48) * Math.PI * 2;
        const p = project({ x: 1.38 * Math.cos(a), y: 1.38 * Math.sin(a), z: 0.2 });
        if (i === 0) ctx.moveTo(p.sx, p.sy);
        else ctx.lineTo(p.sx, p.sy);
      }
      ctx.fillStyle = "rgba(244, 63, 94, 0.16)";
      ctx.fill();
      ctx.strokeStyle = "rgba(244, 63, 94, 0.65)";
      ctx.stroke();
    }

    // [111] 対称軸
    const axisTop = project({ x: 0, y: 0, z: 1.58 });
    const axisBot = project({ x: 0, y: 0, z: -0.92 });
    ctx.strokeStyle = "rgba(250, 204, 21, 0.45)";
    ctx.lineWidth = 1.2;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(axisBot.sx, axisBot.sy);
    ctx.lineTo(axisTop.sx, axisTop.sy);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = "#facc15";
    ctx.font = "bold 10px sans-serif";
    ctx.fillText("C₃ [111]", axisTop.sx + 5, axisTop.sy + 4);

    // ノード変換
    const nodes = baseNodes.map((n) => {
      const tp = transformPoint(n, selectedOp, t, perpField);
      const proj = project(tp);
      return { ...n, ...tp, ...proj };
    });
    const nodeMap = Object.fromEntries(nodes.map((n) => [n.id, n]));

    // 結合線
    const bonds = [
      ["V", "N", "dashed"],
      ["V", "C1", "solid"],
      ["V", "C2", "solid"],
      ["V", "C3", "solid"],
      ["C1", "C2", "tri"],
      ["C2", "C3", "tri"],
      ["C3", "C1", "tri"],
      ...(showBackbonds
        ? [
            ["N", "BN1", "back"],
            ["N", "BN2", "back"],
            ["N", "BN3", "back"],
          ]
        : []),
    ];

    bonds.forEach(([aId, bId, style]) => {
      const a = nodeMap[aId];
      const b = nodeMap[bId];
      if (!a || !b) return;
      ctx.beginPath();
      ctx.moveTo(a.sx, a.sy);
      ctx.lineTo(b.sx, b.sy);

      if (style === "dashed") {
        ctx.strokeStyle = "rgba(148, 163, 184, 0.55)";
        ctx.lineWidth = 1.4;
        ctx.setLineDash([3, 3]);
      } else if (style === "tri") {
        ctx.strokeStyle = "rgba(56, 189, 248, 0.35)";
        ctx.lineWidth = 1.2;
        ctx.setLineDash([]);
      } else if (style === "back") {
        ctx.strokeStyle = "rgba(100, 116, 139, 0.45)";
        ctx.lineWidth = 1.3;
        ctx.setLineDash([]);
      } else {
        ctx.strokeStyle = "rgba(226, 232, 240, 0.65)";
        ctx.lineWidth = 1.8;
        ctx.setLineDash([]);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    });

    // 電気双極子ベクトル p
    if (showDipole) {
      const pStart = project(transformPoint({ x: 0, y: 0, z: -0.05 }, selectedOp, t, perpField));
      const pEnd = project(
        transformPoint({ x: 0, y: 0, z: 0.72, type: "dipole_tip" }, selectedOp, t, perpField)
      );

      ctx.strokeStyle = "#f43f5e";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(pStart.sx, pStart.sy);
      ctx.lineTo(pEnd.sx, pEnd.sy);
      ctx.stroke();

      const ang = Math.atan2(pEnd.sy - pStart.sy, pEnd.sx - pStart.sx);
      ctx.fillStyle = "#f43f5e";
      ctx.beginPath();
      ctx.moveTo(pEnd.sx, pEnd.sy);
      ctx.lineTo(pEnd.sx - 7 * Math.cos(ang - 0.4), pEnd.sy - 7 * Math.sin(ang - 0.4));
      ctx.lineTo(pEnd.sx - 7 * Math.cos(ang + 0.4), pEnd.sy - 7 * Math.sin(ang + 0.4));
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "#fda4af";
      ctx.font = "bold 9.5px sans-serif";
      ctx.fillText("p (双極子)", pEnd.sx + 5, pEnd.sy + 3);
    }

    // 原子の奥行きソート描画
    const sortedNodes = [...nodes].sort((a, b) => b.depth - a.depth);
    sortedNodes.forEach((n) => {
      ctx.beginPath();
      ctx.arc(n.sx, n.sy, n.r, 0, Math.PI * 2);

      if (n.type === "nitrogen") {
        ctx.fillStyle = "#2563eb";
        ctx.fill();
        ctx.strokeStyle = "#93c5fd";
        ctx.lineWidth = 2;
        ctx.stroke();
      } else if (n.type === "vacancy") {
        ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
        ctx.fill();
        ctx.strokeStyle = "#cbd5e1";
        ctx.lineWidth = 1.5;
        ctx.setLineDash([2.5, 2.5]);
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (n.type === "carbon") {
        ctx.fillStyle = "#334155";
        ctx.fill();
        ctx.strokeStyle = "#e2e8f0";
        ctx.lineWidth = 1.6;
        ctx.stroke();
      } else {
        ctx.fillStyle = "#475569";
        ctx.fill();
        ctx.strokeStyle = "#94a3b8";
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      if (n.label) {
        ctx.fillStyle = "#f8fafc";
        ctx.font = "bold 9.5px sans-serif";
        const offset = n.label.length > 1 ? -6 : -3.5;
        ctx.fillText(n.label, n.sx + offset, n.sy + 3.5);
      }
    });
  }, [selectedOp, animProgress, camera, perpField, showMirrors, showDipole, showBackbonds]);

  const handlePointerDown = (e) => {
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    dragRef.current = { active: true, lastX: clientX, lastY: clientY };
  };

  const handlePointerMove = (e) => {
    if (!dragRef.current.active) return;
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    const dx = clientX - dragRef.current.lastX;
    const dy = clientY - dragRef.current.lastY;
    dragRef.current.lastX = clientX;
    dragRef.current.lastY = clientY;

    setCamera((prev) => ({
      ...prev,
      yaw: prev.yaw + dx * 0.012,
      pitch: Math.max(-1.45, Math.min(1.55, prev.pitch + dy * 0.012)),
    }));
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const handleWheel = (e) => {
    e.preventDefault();
    setCamera((prev) => ({
      ...prev,
      zoom: Math.max(0.65, Math.min(1.6, prev.zoom - e.deltaY * 0.001)),
    }));
  };

  const currentOpObj = OPERATIONS.find((o) => o.id === selectedOp) || OPERATIONS[0];
  const isOpPreserved =
    currentOpObj.valid && (!perpField || selectedOp === "E" || selectedOp === "sigma_v1");

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-3 font-sans select-none">
      <div className="max-w-5xl mx-auto space-y-2.5">
        {/* ヘッダー */}
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold tracking-tight text-white">
                NVセンター対称操作シミュレーター
              </h1>
              <span className="px-2 py-0.5 text-[11px] font-mono font-semibold rounded bg-sky-500/15 text-sky-400 border border-sky-500/30">
                点群 {perpField ? "C₁ₕ (破れ)" : "C₃ᵥ"}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              ダイヤモンド中の窒素-空孔中心 (N-V軸 // [111]) の対称操作と反転対称性の破れを検証
            </p>
          </div>

          <div className="flex items-center gap-1 bg-slate-900 p-1 rounded-lg border border-slate-800">
            <span className="text-[10px] text-slate-400 px-1">視点:</span>
            <button
              onClick={() => setViewPreset("oblique")}
              className="px-2 py-0.5 text-[11px] rounded bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
            >
              斜め俯瞰
            </button>
            <button
              onClick={() => setViewPreset("top")}
              className="px-2 py-0.5 text-[11px] rounded bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
            >
              [111]上空
            </button>
            <button
              onClick={() => setViewPreset("side")}
              className="px-2 py-0.5 text-[11px] rounded bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
            >
              真横
            </button>
          </div>
        </header>

        {/* メイン2分割（ブレークポイントなしで常に左：結晶図 / 右：対称操作パネル） */}
        <div className="grid grid-cols-2 gap-2.5 items-stretch">
          {/* 左側：結晶の図 */}
          <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-2 flex flex-col justify-between">
            <div className="relative w-full h-[320px] bg-slate-950 rounded-lg border border-slate-800/80 overflow-hidden">
              <canvas
                ref={canvasRef}
                onMouseDown={handlePointerDown}
                onMouseMove={handlePointerMove}
                onMouseUp={handlePointerUp}
                onMouseLeave={handlePointerUp}
                onTouchStart={handlePointerDown}
                onTouchMove={handlePointerMove}
                onTouchEnd={handlePointerUp}
                onWheel={handleWheel}
                className="w-full h-full cursor-grab active:cursor-grabbing block"
              />

              {/* 左上：不変性判定バッジ */}
              <div
                className={`absolute top-2 left-2 px-2 py-0.5 rounded text-[10px] font-medium border backdrop-blur-sm ${
                  isOpPreserved
                    ? "bg-emerald-950/85 text-emerald-300 border-emerald-500/40"
                    : "bg-rose-950/85 text-rose-300 border-rose-500/40"
                }`}
              >
                {isOpPreserved
                  ? `✓ 構造不変: ${currentOpObj.symbol} は対称操作`
                  : `✕ 非不変: ${currentOpObj.symbol} で配置変化`}
              </div>

              {/* 右上：コンパクト凡例 */}
              <div className="absolute top-2 right-2 bg-slate-900/85 border border-slate-800 rounded px-1.5 py-1 text-[9.5px] leading-tight space-y-0.5 pointer-events-none">
                <div className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-blue-600 inline-block" />
                  <span className="text-slate-200">N (窒素)</span>
                </div>
                <div className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full border border-dashed border-slate-300 inline-block" />
                  <span className="text-slate-200">V (空孔)</span>
                </div>
                <div className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-slate-700 border border-slate-300 inline-block" />
                  <span className="text-slate-200">C₁〜C₃</span>
                </div>
              </div>

              {/* 右下：操作ヒント */}
              <div className="absolute bottom-1.5 right-2 text-[9.5px] text-slate-500 pointer-events-none">
                ドラッグ回転 / ホイール拡大
              </div>
            </div>

            {/* Canvas直下：要素表示トグルバー */}
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 px-1 text-[10px] text-slate-300">
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showMirrors}
                  onChange={(e) => setShowMirrors(e.target.checked)}
                  className="accent-sky-500 w-3 h-3 cursor-pointer"
                />
                <span>鏡映面 (σᵥ)</span>
              </label>
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showDipole}
                  onChange={(e) => setShowDipole(e.target.checked)}
                  className="accent-rose-500 w-3 h-3 cursor-pointer"
                />
                <span>双極子 p</span>
              </label>
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showBackbonds}
                  onChange={(e) => setShowBackbonds(e.target.checked)}
                  className="accent-slate-400 w-3 h-3 cursor-pointer"
                />
                <span>N側バックボンド</span>
              </label>
            </div>
          </div>

          {/* 右側：対称操作のパネル */}
          <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-2.5 flex flex-col justify-between space-y-2">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-200">C₃ᵥ 対称操作（6元）</span>
                <button
                  onClick={() => triggerOperation(selectedOp)}
                  className="px-2 py-0.5 text-[10px] rounded bg-sky-600 hover:bg-sky-500 text-white font-medium cursor-pointer"
                >
                  再生 ↻
                </button>
              </div>

              {/* C3v の6つの操作ボタン */}
              <div className="grid grid-cols-3 gap-1">
                {OPERATIONS.slice(0, 6).map((op) => (
                  <button
                    key={op.id}
                    onClick={() => triggerOperation(op.id)}
                    className={`py-1.5 px-1 rounded-md text-xs font-mono font-semibold transition cursor-pointer border ${
                      selectedOp === op.id
                        ? "bg-sky-600 text-white border-sky-400"
                        : "bg-slate-800/90 text-slate-200 border-slate-700 hover:bg-slate-700"
                    }`}
                  >
                    {op.symbol}
                  </button>
                ))}
              </div>

              {/* 禁止操作の検証 */}
              <div className="pt-0.5">
                <span className="text-[10px] text-slate-400 block mb-1">
                  Tᵈ から失われた操作（非対称検証）:
                </span>
                <div className="grid grid-cols-2 gap-1">
                  {OPERATIONS.slice(6).map((op) => (
                    <button
                      key={op.id}
                      onClick={() => triggerOperation(op.id)}
                      className={`py-1 px-1.5 rounded-md text-[10.5px] font-mono transition cursor-pointer border ${
                        selectedOp === op.id
                          ? "bg-rose-600 text-white border-rose-400"
                          : "bg-slate-800/70 text-rose-300 border-slate-700 hover:bg-slate-700"
                      }`}
                    >
                      {op.symbol}
                    </button>
                  ))}
                </div>
              </div>

              {/* 横電場・歪みによる対称性の破れ */}
              <div className="pt-1 border-t border-slate-800">
                <label className="flex items-center justify-between cursor-pointer py-0.5">
                  <span className="text-[10.5px] text-slate-300">
                    横電場 / 歪み印加 (C₃ᵥ → C₁ₕ)
                  </span>
                  <input
                    type="checkbox"
                    checked={perpField}
                    onChange={(e) => setPerpField(e.target.checked)}
                    className="accent-amber-500 w-3.5 h-3.5 cursor-pointer"
                  />
                </label>
              </div>
            </div>

            {/* 選択中操作の解説カード */}
            <div className="bg-slate-950/90 border border-slate-800 rounded-lg p-2 text-xs space-y-1">
              <div className="font-semibold text-sky-400 text-[11px]">
                {currentOpObj.symbol} : {currentOpObj.name}
              </div>
              <p className="text-[10.5px] text-slate-300 leading-snug">{currentOpObj.desc}</p>
            </div>
          </div>
        </div>

        {/* 下段：指標表 & 群論的解釈セクション */}
        <section className="bg-slate-900/80 border border-slate-800 rounded-xl p-3 select-text">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2 mb-2.5">
            <h2 className="text-xs font-bold text-white">C₃ᵥ 点群の指標表と物理的解釈</h2>
            <div className="flex gap-1">
              <button
                onClick={() => setInfoTab("char_table")}
                className={`px-2 py-0.5 rounded text-[10.5px] font-medium cursor-pointer ${
                  infoTab === "char_table"
                    ? "bg-sky-600 text-white"
                    : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                }`}
              >
                ① C₃ᵥ 指標表と軌道対称性
              </button>
              <button
                onClick={() => setInfoTab("selection_rules")}
                className={`px-2 py-0.5 rounded text-[10.5px] font-medium cursor-pointer ${
                  infoTab === "selection_rules"
                    ? "bg-emerald-600 text-white"
                    : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                }`}
              >
                ② 光学選択則とシュタルク効果
              </button>
            </div>
          </div>

          {infoTab === "char_table" ? (
            <div className="space-y-2 text-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-center border-collapse font-mono text-[10.5px] bg-slate-950 rounded-lg overflow-hidden">
                  <thead>
                    <tr className="bg-slate-800/80 text-slate-200 border-b border-slate-700">
                      <th className="py-1 px-1.5">C₃ᵥ</th>
                      <th className="py-1 px-1.5">E</th>
                      <th className="py-1 px-1.5">2C₃</th>
                      <th className="py-1 px-1.5">3σᵥ</th>
                      <th className="py-1 px-1.5">線形基底</th>
                      <th className="py-1 px-1.5">回転基底</th>
                      <th className="py-1 px-1.5">NV⁻ 状態</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800 text-slate-300">
                    <tr>
                      <td className="py-1 font-bold text-purple-400">A₁</td>
                      <td>+1</td>
                      <td>+1</td>
                      <td>+1</td>
                      <td className="text-sky-300">z (N-V軸)</td>
                      <td>—</td>
                      <td>a₁(N), a₁(C), ¹A₁</td>
                    </tr>
                    <tr>
                      <td className="py-1 font-bold text-amber-400">A₂</td>
                      <td>+1</td>
                      <td>+1</td>
                      <td>-1</td>
                      <td>—</td>
                      <td className="text-amber-300">R_z (S_z)</td>
                      <td>基底状態 ³A₂</td>
                    </tr>
                    <tr>
                      <td className="py-1 font-bold text-emerald-400">E</td>
                      <td>+2</td>
                      <td>-1</td>
                      <td>0</td>
                      <td className="text-emerald-300">(x, y)</td>
                      <td className="text-emerald-300">(R_x, R_y)</td>
                      <td>励起状態 ³E, ¹E</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p className="text-[11px] text-slate-300 leading-relaxed">
                ダイヤモンド母体結晶は点群 <strong>Tᵈ</strong>（24元）を持ちますが、置換型窒素（N）と隣接空孔（V）が [111] 軸に沿って並ぶことで反転対称や $C_2$ 軸が失われ、6元の部分群 <strong>C₃ᵥ</strong> に低下します。これにより空孔のダングリングボンド軌道は全対称の <code className="text-slate-200">a₁</code> と二重縮退した <code className="text-slate-200">e (eₓ, eᵧ)</code> へ分裂します。
              </p>
            </div>
          ) : (
            <div className="space-y-1.5 text-[11px] text-slate-300 leading-relaxed">
              <p>
                <strong className="text-emerald-400">1. 電気双極子遷移と偏光選択則（ZPL 637 nm）：</strong>
                基底状態 <code className="text-slate-200">³A₂</code> から励起状態 <code className="text-slate-200">³E</code> への光学遷移は面内双極子演算子 <code className="text-slate-200">(x, y) ∈ E</code> により許容（<code className="text-slate-200">A₂ ⊗ E ⊗ E ⊃ A₁</code>）となり、双極子は N-V 軸に垂直な面内に存在します。
              </p>
              <p>
                <strong className="text-amber-400">2. 外部電場・歪みによる対称性の破れ（シュタルク効果）：</strong>
                軸に平行な電場（<code className="text-slate-200">E_z ∈ A₁</code>）は <code className="text-slate-200">C₃ᵥ</code> を保ったまま全体エネルギーをシフトさせますが、垂直な電場や局所歪み（<code className="text-slate-200">(E_x, E_y) ∈ E</code>）は対称性を <strong>C₁ₕ</strong> へ低下させ、<code className="text-slate-200">E_x</code> と <code className="text-slate-200">E_y</code> 準位を分裂させます。
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}