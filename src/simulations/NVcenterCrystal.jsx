import { useEffect, useMemo, useRef, useState } from "react";

// 幾何定数（ダイヤモンド正四面体配位: cos(109.47°) = -1/3, sin(109.47°) = 2√2/3）
const BOND_LEN = 1.05;
const SIN_TET = (2 * Math.sqrt(2)) / 3;
const COS_TET = -1 / 3;
const Z_N = 0.36;
const Z_V = -0.36;

// NVセンターの基本サイト（N, Vacancy, 空孔に隣接する3つの炭素 C1, C2, C3）
const BASE_SITES = [
  { id: "N", label: "N", name: "窒素原子 (N)", type: "N", pos: [0, 0, Z_N], radius: 17 },
  { id: "V", label: "V", name: "空孔 (Vacancy)", type: "V", pos: [0, 0, Z_V], radius: 15 },
  ...[0, 1, 2].map((k) => {
    const phi = (k * 2 * Math.PI) / 3;
    return {
      id: `C${k + 1}`,
      label: `C${k + 1}`,
      name: `隣接炭素 C${k + 1}`,
      type: "C",
      pos: [
        BOND_LEN * SIN_TET * Math.cos(phi),
        BOND_LEN * SIN_TET * Math.sin(phi),
        Z_V + BOND_LEN * COS_TET,
      ],
      radius: 14,
    };
  }),
];

// 窒素側の第2近接炭素（バックボンド炭素: 食い違い配座の視覚化用）
const BACKBOND_CARBONS = [0, 1, 2].map((k) => {
  const phi = Math.PI / 3 + (k * 2 * Math.PI) / 3;
  return {
    id: `Cb${k + 1}`,
    label: `C'${k + 1}`,
    pos: [
      BOND_LEN * SIN_TET * Math.cos(phi),
      BOND_LEN * SIN_TET * Math.sin(phi),
      Z_N - BOND_LEN * COS_TET,
    ],
  };
});

// 3x3行列とベクトルの積
function applyMatrix(M, v) {
  return [
    M[0][0] * v[0] + M[0][1] * v[1] + M[0][2] * v[2],
    M[1][0] * v[0] + M[1][1] * v[1] + M[1][2] * v[2],
    M[2][0] * v[0] + M[2][1] * v[1] + M[2][2] * v[2],
  ];
}

// z軸まわりの回転行列
function rotZ(rad) {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return [
    [c, -s, 0],
    [s, c, 0],
    [0, 0, 1],
  ];
}

// x軸まわりの回転行列
function rotX(rad) {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return [
    [1, 0, 0],
    [0, c, -s],
    [0, s, c],
  ];
}

// z軸を含む方位角 phi の鏡映面に対する鏡映行列（法線: (-sin phi, cos phi, 0)）
function reflectSigmaV(phi, t = 1) {
  const nx = -Math.sin(phi);
  const ny = Math.cos(phi);
  const f = 2 * t;
  return [
    [1 - f * nx * nx, -f * nx * ny, 0],
    [-f * ny * nx, 1 - f * ny * ny, 0],
    [0, 0, 1],
  ];
}

// 点群 C3v の対称操作 ＋ 対称性の破れ検証用操作
const OPERATIONS = [
  {
    id: "E",
    symbol: "E",
    name: "恒等操作",
    group: "C3v",
    classId: "E",
    det: 1,
    desc: "すべての原子を元の位置に保つ基準操作。",
    getMatrix: () => [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ],
  },
  {
    id: "C3+",
    symbol: "C₃⁺",
    name: "+120° 回転 ([111]軸)",
    group: "C3v",
    classId: "2C3",
    det: 1,
    desc: "N-V軸（[111]方向）まわりに反時計回りで120°回転。C1→C2→C3→C1 と巡回置換されます。",
    getMatrix: (t) => rotZ((t * 2 * Math.PI) / 3),
  },
  {
    id: "C3-",
    symbol: "C₃⁻",
    name: "-120° 回転 ([111]軸)",
    group: "C3v",
    classId: "2C3",
    det: 1,
    desc: "N-V軸（[111]方向）まわりに時計回りで120°回転。C1→C3→C2→C1 と巡回置換されます。",
    getMatrix: (t) => rotZ((-t * 2 * Math.PI) / 3),
  },
  {
    id: "sv1",
    symbol: "σᵥ₁",
    name: "鏡映面 σᵥ₁ (C1を含む面)",
    group: "C3v",
    classId: "3sv",
    det: -1,
    desc: "N・V・C1 を含む垂直鏡映面での反転。C2 と C3 が入れ替わり、全体構造は不変です。",
    getMatrix: (t) => reflectSigmaV(0, t),
  },
  {
    id: "sv2",
    symbol: "σᵥ₂",
    name: "鏡映面 σᵥ₂ (C2を含む面)",
    group: "C3v",
    classId: "3sv",
    det: -1,
    desc: "N・V・C2 を含む垂直鏡映面での反転。C1 と C3 が入れ替わります。",
    getMatrix: (t) => reflectSigmaV((2 * Math.PI) / 3, t),
  },
  {
    id: "sv3",
    symbol: "σᵥ₃",
    name: "鏡映面 σᵥ₃ (C3を含む面)",
    group: "C3v",
    classId: "3sv",
    det: -1,
    desc: "N・V・C3 を含む垂直鏡映面での反転。C1 と C2 が入れ替わります。",
    getMatrix: (t) => reflectSigmaV((4 * Math.PI) / 3, t),
  },
  {
    id: "inv",
    symbol: "i",
    name: "空間反転 (中心反転)",
    group: "broken",
    classId: null,
    det: -1,
    desc: "原点に対する反転 (r → -r)。N と空孔 V が異なる要素であるため対称性が破れます（永久電気双極子の起源）。",
    getMatrix: (t) => {
      const s = 1 - 2 * t;
      return [
        [s, 0, 0],
        [0, s, 0],
        [0, 0, s],
      ];
    },
  },
  {
    id: "sh",
    symbol: "σₕ",
    name: "水平鏡映 (xy面)",
    group: "broken",
    classId: null,
    det: -1,
    desc: "N-V軸に垂直な面での鏡映 (z → -z)。N と V が上下反転し、隣接炭素の配位も一致しません。",
    getMatrix: (t) => [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1 - 2 * t],
    ],
  },
  {
    id: "C2p",
    symbol: "C₂'",
    name: "180° 回転 (軸に垂直)",
    group: "broken",
    classId: null,
    det: 1,
    desc: "N-V軸に直交する軸まわりの180°回転。N と V が入れ替わるため C3v には含まれません。",
    getMatrix: (t) => rotX(t * Math.PI),
  },
  {
    id: "S6",
    symbol: "S₆⁺",
    name: "60° 回映操作",
    group: "broken",
    classId: null,
    det: -1,
    desc: "60°回転＋水平鏡映。反転中心を持つ欠陥では保存されますが、NVセンターでは破れます。",
    getMatrix: (t) => {
      const r = rotZ((t * Math.PI) / 3);
      const sz = 1 - 2 * t;
      return [
        [r[0][0], r[0][1], 0],
        [r[1][0], r[1][1], 0],
        [0, 0, sz],
      ];
    },
  },
];

// C3v 指標表データ
const CHARACTER_TABLE = {
  classes: [
    { id: "E", label: "E" },
    { id: "2C3", label: "2C₃" },
    { id: "3sv", label: "3σᵥ" },
  ],
  rows: [
    {
      irrep: "A₁",
      values: ["+1", "+1", "+1"],
      linear: "z",
      quadratic: "x²+y², z²",
      nvNote: "全対称軌道 (a₁) / 軸方向電場 E_z",
    },
    {
      irrep: "A₂",
      values: ["+1", "+1", "-1"],
      linear: "Rz",
      quadratic: "—",
      nvNote: "基底スピン三重項 ³A₂ (ms = 0, ±1)",
    },
    {
      irrep: "E",
      values: ["+2", "-1", "0"],
      linear: "(x, y), (Rx, Ry)",
      quadratic: "(x²-y², xy), (xz, yz)",
      nvNote: "励起状態 ³E (ex, ey軌道二重項)",
    },
  ],
};

export default function NvSymmetry() {
  const canvasRef = useRef(null);
  const [selectedOpId, setSelectedOpId] = useState("E");
  const [activeTab, setActiveTab] = useState("matrix");
  const [showPlanes, setShowPlanes] = useState(true);
  const [showBackbonds, setShowBackbonds] = useState(true);
  const [showDipole, setShowDipole] = useState(true);
  const [animTrigger, setAnimTrigger] = useState(0);

  // アニメーション・カメラ状態（60fpsループ用）
  const viewRef = useRef({
    yaw: 0.58,
    pitch: 0.36,
    zoom: 1.0,
    isDragging: false,
    lastX: 0,
    lastY: 0,
    progress: 1,
    opId: "E",
    showPlanes: true,
    showBackbonds: true,
    showDipole: true,
  });

  const currentOp = useMemo(
    () => OPERATIONS.find((op) => op.id === selectedOpId) || OPERATIONS[0],
    [selectedOpId]
  );

  // 操作選択時のアニメーション開始
  useEffect(() => {
    viewRef.current.opId = selectedOpId;
    viewRef.current.progress = selectedOpId === "E" ? 1 : 0;
  }, [selectedOpId, animTrigger]);

  useEffect(() => {
    viewRef.current.showPlanes = showPlanes;
    viewRef.current.showBackbonds = showBackbonds;
    viewRef.current.showDipole = showDipole;
  }, [showPlanes, showBackbonds, showDipole]);

  // 変換行列とサイト置換の厳密計算（t = 1）
  const analysis = useMemo(() => {
    const M = currentOp.getMatrix(1);
    const mappings = BASE_SITES.map((site) => {
      const transformed = applyMatrix(M, site.pos);
      const matched = BASE_SITES.find((target) => {
        if (target.type !== site.type) return false;
        const dx = target.pos[0] - transformed[0];
        const dy = target.pos[1] - transformed[1];
        const dz = target.pos[2] - transformed[2];
        return Math.hypot(dx, dy, dz) < 0.05;
      });
      return {
        from: site,
        to: matched || null,
        transformed,
      };
    });
    const isInvariant = mappings.every((m) => m.to !== null);
    return { matrix: M, mappings, isInvariant };
  }, [currentOp]);

  // 視点プリセット変更
  const setCameraPreset = (yaw, pitch) => {
    viewRef.current.yaw = yaw;
    viewRef.current.pitch = pitch;
  };

  // 3D Canvas レンダリングループ
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    let frameId;

    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      canvas.width = rect.width * dpr;
      canvas.height = rect.height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    // 3D -> 2D 透視投影
    const project = (pos, width, height) => {
      const { yaw, pitch, zoom } = viewRef.current;
      // Z軸まわり回転 (yaw)
      const cy = Math.cos(yaw);
      const sy = Math.sin(yaw);
      const x1 = pos[0] * cy - pos[1] * sy;
      const y1 = pos[0] * sy + pos[1] * cy;
      const z1 = pos[2];

      // X軸まわり傾き (pitch) — Z軸を上向きに保つ
      const cp = Math.cos(pitch);
      const sp = Math.sin(pitch);
      const x2 = x1;
      const y2 = y1 * sp + z1 * cp; // 画面上方向
      const z2 = -y1 * cp + z1 * sp; // 奥行き（手前が正）

      const fov = 4.2;
      const scale = (Math.min(width, height) * 0.34 * zoom) / (1 - z2 / fov);
      return {
        x: width / 2 + x2 * scale,
        y: height / 2 - y2 * scale,
        z: z2,
        scale: scale / (Math.min(width, height) * 0.34),
      };
    };

    const easeInOutCubic = (t) =>
      t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

    const render = () => {
      const { width, height } = canvas.getBoundingClientRect();
      ctx.clearRect(0, 0, width, height);

      // アニメーション進行更新
      if (viewRef.current.progress < 1) {
        viewRef.current.progress = Math.min(1, viewRef.current.progress + 0.024);
      }
      const t = easeInOutCubic(viewRef.current.progress);
      const opObj = OPERATIONS.find((o) => o.id === viewRef.current.opId) || OPERATIONS[0];
      const M = opObj.getMatrix(t);

      // 背景グリッド（微細な座標基準）
      ctx.strokeStyle = "rgba(148, 163, 184, 0.06)";
      ctx.lineWidth = 1;
      const step = 32;
      for (let gx = (width / 2) % step; gx < width; gx += step) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, height);
        ctx.stroke();
      }
      for (let gy = (height / 2) % step; gy < height; gy += step) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(width, gy);
        ctx.stroke();
      }

      // 1. 鏡映面 σv1, σv2, σv3 の描画
      if (viewRef.current.showPlanes) {
        const planeAngles = [
          { phi: 0, label: "σᵥ₁", color: "rgba(56, 189, 248, 0.09)", stroke: "rgba(56, 189, 248, 0.32)" },
          { phi: (2 * Math.PI) / 3, label: "σᵥ₂", color: "rgba(168, 85, 247, 0.08)", stroke: "rgba(168, 85, 247, 0.30)" },
          { phi: (4 * Math.PI) / 3, label: "σᵥ₃", color: "rgba(52, 211, 153, 0.08)", stroke: "rgba(52, 211, 153, 0.30)" },
        ];
        const rMax = 1.25;
        const zTop = 0.85;
        const zBot = -0.95;

        planeAngles.forEach((pl) => {
          const ux = Math.cos(pl.phi) * rMax;
          const uy = Math.sin(pl.phi) * rMax;
          const pts = [
            project([0, 0, zTop], width, height),
            project([ux, uy, zTop], width, height),
            project([ux, uy, zBot], width, height),
            project([0, 0, zBot], width, height),
          ];
          ctx.beginPath();
          pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
          ctx.closePath();
          ctx.fillStyle = pl.color;
          ctx.fill();
          ctx.strokeStyle = pl.stroke;
          ctx.setLineDash([4, 4]);
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.setLineDash([]);

          ctx.fillStyle = pl.stroke;
          ctx.font = "600 11px ui-monospace, SFMono-Regular, monospace";
          ctx.fillText(pl.label, pts[1].x + 4, pts[1].y);
        });
      }

      // 2. [111] 主対称軸 (C3軸)
      const axisBot = project([0, 0, -1.25], width, height);
      const axisTop = project([0, 0, 1.3], width, height);
      ctx.beginPath();
      ctx.moveTo(axisBot.x, axisBot.y);
      ctx.lineTo(axisTop.x, axisTop.y);
      ctx.strokeStyle = "rgba(250, 204, 21, 0.45)";
      ctx.setLineDash([6, 4]);
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = "rgba(250, 204, 21, 0.85)";
      ctx.font = "600 11px ui-sans-serif, system-ui, sans-serif";
      ctx.fillText("C₃ [111]", axisTop.x + 6, axisTop.y + 4);

      // 3. 元の基準位置ゴースト（移動前の位置を薄く表示）
      if (opObj.id !== "E") {
        BASE_SITES.forEach((site) => {
          const gp = project(site.pos, width, height);
          const gr = site.radius * gp.scale;
          ctx.beginPath();
          ctx.arc(gp.x, gp.y, gr, 0, Math.PI * 2);
          ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
          ctx.setLineDash([3, 3]);
          ctx.lineWidth = 1.2;
          ctx.stroke();
          ctx.setLineDash([]);
        });
      }

      // 4. 変換後の各原子座標と描画リスト構築（Zソート用）
      const transformedSites = BASE_SITES.map((site) => {
        const pos3d = applyMatrix(M, site.pos);
        return {
          ...site,
          pos3d,
          proj: project(pos3d, width, height),
        };
      });

      const siteMap = Object.fromEntries(transformedSites.map((s) => [s.id, s]));

      // ボンド描画（V - C1, C2, C3 および N - V 軸）
      const drawBond = (p1, p2, color, dashed = false, widthPx = 2.5) => {
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.strokeStyle = color;
        ctx.lineWidth = widthPx;
        if (dashed) ctx.setLineDash([4, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      };

      // バックボンド炭素（オプション表示）
      if (viewRef.current.showBackbonds) {
        BACKBOND_CARBONS.forEach((cb) => {
          const pos3d = applyMatrix(M, cb.pos);
          const pCb = project(pos3d, width, height);
          drawBond(siteMap.N.proj, pCb, "rgba(148, 163, 184, 0.28)", false, 2);

          const r = 9 * pCb.scale;
          ctx.beginPath();
          ctx.arc(pCb.x, pCb.y, r, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(71, 85, 105, 0.55)";
          ctx.fill();
          ctx.strokeStyle = "rgba(148, 163, 184, 0.4)";
          ctx.lineWidth = 1;
          ctx.stroke();
        });
      }

      // 空孔と隣接炭素 C1, C2, C3 の結合（ダングリングボンド）
      ["C1", "C2", "C3"].forEach((cid) => {
        drawBond(siteMap.V.proj, siteMap[cid].proj, "rgba(56, 189, 248, 0.55)", true, 2.2);
      });
      // N - V 軸結合
      drawBond(siteMap.N.proj, siteMap.V.proj, "rgba(244, 114, 182, 0.6)", true, 2);

      // 5. 電気双極子モーメントベクトル p（オプション表示）
      if (viewRef.current.showDipole) {
        const pStart = project(applyMatrix(M, [0.28, 0, Z_V + 0.05]), width, height);
        const pEnd = project(applyMatrix(M, [0.28, 0, Z_N - 0.05]), width, height);
        ctx.beginPath();
        ctx.moveTo(pStart.x, pStart.y);
        ctx.lineTo(pEnd.x, pEnd.y);
        ctx.strokeStyle = "#fb7185";
        ctx.lineWidth = 2.2;
        ctx.stroke();

        // 矢じり
        const angle = Math.atan2(pEnd.y - pStart.y, pEnd.x - pStart.x);
        const headLen = 8;
        ctx.beginPath();
        ctx.moveTo(pEnd.x, pEnd.y);
        ctx.lineTo(
          pEnd.x - headLen * Math.cos(angle - Math.PI / 6),
          pEnd.y - headLen * Math.sin(angle - Math.PI / 6)
        );
        ctx.lineTo(
          pEnd.x - headLen * Math.cos(angle + Math.PI / 6),
          pEnd.y - headLen * Math.sin(angle + Math.PI / 6)
        );
        ctx.closePath();
        ctx.fillStyle = "#fb7185";
        ctx.fill();

        ctx.fillStyle = "#fda4af";
        ctx.font = "600 11px ui-sans-serif, system-ui, sans-serif";
        ctx.fillText("p (双極子)", pEnd.x + 6, pEnd.y);
      }

      // 6. 奥行き順（Zソート）で原子を描画
      const sortedSites = [...transformedSites].sort((a, b) => a.proj.z - b.proj.z);
      sortedSites.forEach((site) => {
        const { x, y, scale } = site.proj;
        const r = site.radius * scale;

        if (site.type === "V") {
          // 空孔（Vacancy）: グロー＋破線リング
          const glow = ctx.createRadialGradient(x, y, 1, x, y, r * 1.4);
          glow.addColorStop(0, "rgba(244, 114, 182, 0.45)");
          glow.addColorStop(1, "rgba(244, 114, 182, 0)");
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(x, y, r * 1.4, 0, Math.PI * 2);
          ctx.fill();

          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(15, 23, 42, 0.75)";
          ctx.fill();
          ctx.strokeStyle = "#f472b6";
          ctx.setLineDash([4, 3]);
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.setLineDash([]);
        } else {
          // 窒素(N)または炭素(C): 立体グラデーション球体
          const grad = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.15, x, y, r);
          if (site.type === "N") {
            grad.addColorStop(0, "#93c5fd");
            grad.addColorStop(0.55, "#2563eb");
            grad.addColorStop(1, "#1e3a8a");
          } else {
            grad.addColorStop(0, "#cbd5e1");
            grad.addColorStop(0.55, "#475569");
            grad.addColorStop(1, "#0f172a");
          }
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fillStyle = grad;
          ctx.fill();
          ctx.strokeStyle = site.type === "N" ? "#bfdbfe" : "#94a3b8";
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }

        // ラベル描画
        ctx.fillStyle = "#ffffff";
        ctx.font = `700 ${Math.max(10, Math.round(11 * scale))}px ui-sans-serif, system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(site.label, x, y);
        ctx.textAlign = "left";
        ctx.textBaseline = "alphabetic";
      });

      frameId = requestAnimationFrame(render);
    };

    render();
    return () => {
      cancelAnimationFrame(frameId);
      window.removeEventListener("resize", resize);
    };
  }, []);

  // マウスドラッグ＆ホイール操作
  const handlePointerDown = (e) => {
    viewRef.current.isDragging = true;
    viewRef.current.lastX = e.clientX;
    viewRef.current.lastY = e.clientY;
  };
  const handlePointerMove = (e) => {
    if (!viewRef.current.isDragging) return;
    const dx = e.clientX - viewRef.current.lastX;
    const dy = e.clientY - viewRef.current.lastY;
    viewRef.current.yaw += dx * 0.008;
    viewRef.current.pitch = Math.max(-1.45, Math.min(1.45, viewRef.current.pitch + dy * 0.008));
    viewRef.current.lastX = e.clientX;
    viewRef.current.lastY = e.clientY;
  };
  const handlePointerUp = () => {
    viewRef.current.isDragging = false;
  };
  const handleWheel = (e) => {
    e.preventDefault();
    const factor = e.deltaY > 0 ? 0.92 : 1.08;
    viewRef.current.zoom = Math.max(0.55, Math.min(2.2, viewRef.current.zoom * factor));
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4 md:p-6 font-sans">
      <div className="max-w-6xl mx-auto space-y-4">
        {/* ヘッダー */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-lg md:text-xl font-bold text-white tracking-tight">
                NVセンター 対称操作シミュレーター
              </h1>
              <span className="px-2.5 py-0.5 text-xs font-mono font-semibold rounded-full bg-sky-500/15 text-sky-300 border border-sky-500/30">
                点群 C₃ᵥ
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              ダイヤモンド中の窒素-空孔中心（N-V軸 // [111]）の対称操作と反転対称性の破れを検証
            </p>
          </div>

          {/* 視点プリセット */}
          <div className="flex items-center gap-1.5 text-xs">
            <span className="text-slate-400 mr-1">視点:</span>
            <button
              onClick={() => setCameraPreset(0.58, 0.36)}
              className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 transition cursor-pointer"
            >
              斜め俯瞰
            </button>
            <button
              onClick={() => setCameraPreset(0, 1.42)}
              className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 transition cursor-pointer"
            >
              [111]軸上空
            </button>
            <button
              onClick={() => setCameraPreset(0, 0.05)}
              className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 transition cursor-pointer"
            >
              真横 (Side)
            </button>
          </div>
        </div>

        {/* メイン領域: 左3Dビュー + 右コントロール・数理解析 */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* 左カラム: 3D Canvas */}
          <div className="lg:col-span-7 flex flex-col gap-3">
            <div className="relative rounded-xl border border-slate-800 bg-slate-900/90 overflow-hidden">
              <canvas
                ref={canvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerLeave={handlePointerUp}
                onWheel={handleWheel}
                className="w-full h-[380px] md:h-[430px] block cursor-grab active:cursor-grabbing touch-none"
              />

              {/* 左上ステータスバッジ */}
              <div className="absolute top-3 left-3 flex flex-col gap-1.5 pointer-events-none">
                <div
                  className={`px-3 py-1.5 rounded-lg border text-xs font-medium backdrop-blur-md ${
                    analysis.isInvariant
                      ? "bg-emerald-950/75 border-emerald-500/40 text-emerald-300"
                      : "bg-rose-950/80 border-rose-500/45 text-rose-300"
                  }`}
                >
                  {analysis.isInvariant
                    ? `✓ 構造不変: ${currentOp.symbol} は C₃ᵥ の対称操作`
                    : `✕ 対称性の破れ: ${currentOp.symbol} では構造が一致しない`}
                </div>
              </div>

              {/* 右上凡例 */}
              <div className="absolute top-3 right-3 bg-slate-950/75 backdrop-blur-md border border-slate-800 rounded-lg px-2.5 py-2 text-[11px] space-y-1 pointer-events-none">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-blue-500 inline-block" />
                  <span className="text-slate-300">N (窒素原子)</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full border border-dashed border-pink-400 inline-block" />
                  <span className="text-slate-300">V (空孔)</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-slate-500 inline-block" />
                  <span className="text-slate-300">C₁〜C₃ (隣接炭素)</span>
                </div>
              </div>

              {/* 下部表示オプション */}
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-slate-950/80 border-t border-slate-800/80 text-xs">
                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-1.5 text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showPlanes}
                      onChange={(e) => setShowPlanes(e.target.checked)}
                      className="accent-sky-500"
                    />
                    鏡映面 (σᵥ)
                  </label>
                  <label className="flex items-center gap-1.5 text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showDipole}
                      onChange={(e) => setShowDipole(e.target.checked)}
                      className="accent-rose-500"
                    />
                    電気双極子 p
                  </label>
                  <label className="flex items-center gap-1.5 text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showBackbonds}
                      onChange={(e) => setShowBackbonds(e.target.checked)}
                      className="accent-slate-400"
                    />
                    N側バックボンド炭素
                  </label>
                </div>
                <span className="text-[11px] text-slate-500">ドラッグで回転 / ホイールで拡大</span>
              </div>
            </div>

            {/* 操作解説ボックス */}
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-sky-400">{currentOp.symbol}</span>
                  <span className="text-sm font-semibold text-white">{currentOp.name}</span>
                </div>
                <p className="text-xs text-slate-300 mt-1 leading-relaxed">{currentOp.desc}</p>
              </div>
              {currentOp.id !== "E" && (
                <button
                  onClick={() => setAnimTrigger((n) => n + 1)}
                  className="shrink-0 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 transition cursor-pointer"
                >
                  再生 ↻
                </button>
              )}
            </div>
          </div>

          {/* 右カラム: 操作ボタン＋数理・物理タブ */}
          <div className="lg:col-span-5 flex flex-col gap-3">
            {/* 対称操作ボタン群 */}
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5 space-y-3">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-400 mb-2">
                  点群 C₃ᵥ の対称操作（6元・構造不変）
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {OPERATIONS.filter((op) => op.group === "C3v").map((op) => (
                    <button
                      key={op.id}
                      onClick={() => setSelectedOpId(op.id)}
                      className={`py-2 px-2 rounded-lg border text-xs font-mono font-semibold transition cursor-pointer ${
                        selectedOpId === op.id
                          ? "bg-sky-600 border-sky-400 text-white shadow-sm"
                          : "bg-slate-800/80 border-slate-700/70 text-slate-200 hover:bg-slate-800"
                      }`}
                    >
                      {op.symbol}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-2 border-t border-slate-800">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-rose-400 mb-2">
                  NVで破れる操作（反転・水平鏡映の検証）
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {OPERATIONS.filter((op) => op.group === "broken").map((op) => (
                    <button
                      key={op.id}
                      onClick={() => setSelectedOpId(op.id)}
                      className={`py-1.5 px-2 rounded-lg border text-xs font-mono font-semibold transition cursor-pointer ${
                        selectedOpId === op.id
                          ? "bg-rose-600 border-rose-400 text-white"
                          : "bg-slate-800/60 border-slate-700/60 text-slate-300 hover:bg-slate-800"
                      }`}
                    >
                      {op.symbol}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* 情報パネルタブ */}
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 flex-1 flex flex-col overflow-hidden">
              <div className="flex border-b border-slate-800 text-xs font-medium">
                {[
                  { id: "matrix", label: "変換行列・置換" },
                  { id: "char", label: "C₃ᵥ 指標表" },
                  { id: "physics", label: "物性・シュタルク効果" },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex-1 py-2.5 text-center transition cursor-pointer ${
                      activeTab === tab.id
                        ? "bg-slate-800/90 text-sky-400 border-b-2 border-sky-400"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="p-3.5 text-xs flex-1 overflow-y-auto space-y-3">
                {/* タブ1: 変換行列とサイト置換 */}
                {activeTab === "matrix" && (
                  <>
                    <div>
                      <div className="flex items-center justify-between text-slate-400 mb-1.5">
                        <span>3×3 直交変換行列 R ({currentOp.symbol})</span>
                        <span className="font-mono text-slate-300">
                          det(R) = {currentOp.det > 0 ? "+1 (回転)" : "-1 (鏡映/反転)"}
                        </span>
                      </div>
                      <div className="bg-slate-950/90 border border-slate-800 rounded-lg p-2.5 font-mono text-center">
                        {analysis.matrix.map((row, rIdx) => (
                          <div key={rIdx} className="grid grid-cols-3 gap-2 py-0.5 text-slate-200">
                            {row.map((val, cIdx) => (
                              <span key={cIdx}>
                                {Math.abs(val) < 1e-6 ? "0.000" : val.toFixed(3)}
                              </span>
                            ))}
                          </div>
                        ))}
                      </div>
                    </div>

                    <div>
                      <div className="text-slate-400 mb-1.5">原子サイトの置換対応</div>
                      <div className="border border-slate-800 rounded-lg overflow-hidden">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="bg-slate-950 text-slate-400 border-b border-slate-800">
                              <th className="py-1.5 px-2.5">元のサイト</th>
                              <th className="py-1.5 px-2.5">移動先</th>
                              <th className="py-1.5 px-2.5">判定</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-800/70 font-mono">
                            {analysis.mappings.map((m) => (
                              <tr key={m.from.id}>
                                <td className="py-1.5 px-2.5 text-slate-200">{m.from.label}</td>
                                <td className="py-1.5 px-2.5 text-slate-200">
                                  {m.to ? m.to.label : "該当なし"}
                                </td>
                                <td className="py-1.5 px-2.5">
                                  {m.to ? (
                                    <span className="text-emerald-400">一致</span>
                                  ) : (
                                    <span className="text-rose-400">不一致</span>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </>
                )}

                {/* タブ2: C3v 指標表 */}
                {activeTab === "char" && (
                  <div className="space-y-3">
                    <p className="text-slate-400 leading-relaxed">
                      選択中の操作が属する共役類をハイライト表示しています。
                    </p>
                    <div className="border border-slate-800 rounded-lg overflow-x-auto">
                      <table className="w-full text-center border-collapse font-mono">
                        <thead>
                          <tr className="bg-slate-950 text-slate-300 border-b border-slate-800">
                            <th className="py-2 px-2 text-left">C₃ᵥ</th>
                            {CHARACTER_TABLE.classes.map((cls) => (
                              <th
                                key={cls.id}
                                className={`py-2 px-2 ${
                                  currentOp.classId === cls.id
                                    ? "bg-sky-500/20 text-sky-300"
                                    : ""
                                }`}
                              >
                                {cls.label}
                              </th>
                            ))}
                            <th className="py-2 px-2 text-left font-sans">基底関数</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800">
                          {CHARACTER_TABLE.rows.map((row) => (
                            <tr key={row.irrep}>
                              <td className="py-2 px-2 text-left font-bold text-white">
                                {row.irrep}
                              </td>
                              {row.values.map((val, idx) => {
                                const clsId = CHARACTER_TABLE.classes[idx].id;
                                return (
                                  <td
                                    key={clsId}
                                    className={`py-2 px-2 ${
                                      currentOp.classId === clsId
                                        ? "bg-sky-500/15 text-sky-200 font-semibold"
                                        : "text-slate-300"
                                    }`}
                                  >
                                    {val}
                                  </td>
                                );
                              })}
                              <td className="py-2 px-2 text-left text-[11px] text-slate-400">
                                {row.linear}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="space-y-1.5 bg-slate-950/70 p-2.5 rounded-lg border border-slate-800/80">
                      {CHARACTER_TABLE.rows.map((row) => (
                        <div key={row.irrep} className="flex gap-2">
                          <span className="font-mono font-bold text-sky-400 w-7 shrink-0">
                            {row.irrep}:
                          </span>
                          <span className="text-slate-300">{row.nvNote}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* タブ3: 物性・シュタルク効果 */}
                {activeTab === "physics" && (
                  <div className="space-y-2.5 text-slate-300 leading-relaxed">
                    <div className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800">
                      <div className="font-semibold text-white mb-1">
                        1. 反転対称性の破れと線形シュタルク効果
                      </div>
                      <p className="text-slate-400">
                        NVセンターは窒素（N）と空孔（V）が非対称に並ぶため空間反転{" "}
                        <span className="font-mono text-rose-400">i</span>{" "}
                        を持ちません。そのため [111] 軸方向に永久電気双極子モーメント{" "}
                        <span className="font-mono text-rose-300">p</span>{" "}
                        が存在し、外部電場に対して一次（線形）のシュタルクシフトを示します。これがナノスケール電場センサーとして機能する理由です。
                      </p>
                    </div>

                    <div className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800">
                      <div className="font-semibold text-white mb-1">
                        2. 励起状態 ³E の軌道二重縮退
                      </div>
                      <p className="text-slate-400">
                        基底状態 <span className="font-mono text-sky-300">³A₂</span>{" "}
                        は軌道非縮退ですが、励起状態{" "}
                        <span className="font-mono text-sky-300">³E</span>{" "}
                        は2次元既約表現に属するため軌道二重縮退しています。C₃ 対称性を破る横方向電場や結晶歪みが加わると、{" "}
                        <span className="font-mono">Eₓ, Eᵧ</span> 準位が大きく分裂します。
                      </p>
                    </div>

                    <div className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800">
                      <div className="font-semibold text-white mb-1">
                        3. ゼロフォノン線（637 nm）の偏光選択則
                      </div>
                      <p className="text-slate-400">
                        <span className="font-mono">³A₂ ↔ ³E</span>{" "}
                        の光学遷移は電気双極子演算子の面内成分{" "}
                        <span className="font-mono">(x, y) ∈ E</span>{" "}
                        によって許容となるため、N-V軸に垂直な面内の偏光と強く結合します。
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}