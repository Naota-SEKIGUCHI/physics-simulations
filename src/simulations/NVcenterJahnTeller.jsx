import React, { useState, useEffect, useRef, useCallback } from "react";

// NV- 励起状態 (3E) E⊗e ヤーン・テラー効果シミュレーター
// 物理モデル:
// H_JT = (1/2) K (Qx^2 + Qy^2) I + [ A  B ; B -A ]
// A = -F Qx + G (Qx^2 - Qy^2),  B = F Qy + 2 G Qx Qy
// 固有値: V_± = (1/2) K ρ^2 ± sqrt(A^2 + B^2)

const K_SPRING = 1.0;

function calcPotentialAndState(qx, qy, F, G) {
  const rho2 = qx * qx + qy * qy;
  const rho = Math.sqrt(rho2);
  const A = -F * qx + G * (qx * qx - qy * qy);
  const B = F * qy + 2 * G * qx * qy;
  const R = Math.sqrt(A * A + B * B);

  const elastic = 0.5 * K_SPRING * rho2;
  const vMinus = elastic - R;
  const vPlus = elastic + R;

  // 下側断熱状態 |ψ_-> = cos(θ/2)|Ex> + sin(θ/2)|Ey>
  let theta = 0;
  if (R > 1e-6) {
    theta = Math.atan2(-B, -A);
  }

  // 解析的勾配 -∇V_- (ランジュバン動力学用)
  let fx = -K_SPRING * qx;
  let fy = -K_SPRING * qy;
  if (R > 1e-5) {
    const dAdQx = -F + 2 * G * qx;
    const dAdQy = -2 * G * qy;
    const dBdQx = 2 * G * qy;
    const dBdQy = F + 2 * G * qx;
    const dRdQx = (A * dAdQx + B * dBdQx) / R;
    const dRdQy = (A * dAdQy + B * dBdQy) / R;
    fx += dRdQx;
    fy += dRdQy;
  }

  return { rho, vMinus, vPlus, R, theta, fx, fy };
}

// 現在の点群対称性を判定
function detectSymmetry(qx, qy) {
  const rho = Math.hypot(qx, qy);
  if (rho < 0.08) return { group: "C3v", label: "高い対称性（3回軸・鏡映面3枚）", mirrorIdx: -1 };

  const phi = Math.atan2(qy, qx);
  const mirrorAngles = [0, Math.PI / 3, (2 * Math.PI) / 3, Math.PI, -(2 * Math.PI) / 3, -Math.PI / 3];
  for (let i = 0; i < mirrorAngles.length; i++) {
    let diff = Math.abs(phi - mirrorAngles[i]);
    if (diff > Math.PI) diff = 2 * Math.PI - diff;
    if (diff < 0.09) {
      const carbonIdx = i % 3;
      return {
        group: "C1h (Cs)",
        label: "対称性の破れ（鏡映面1枚のみ残存）",
        mirrorIdx: carbonIdx,
      };
    }
  }
  return { group: "C1", label: "一般歪み（鏡映対称なし）", mirrorIdx: -1 };
}

export default function NVcenterJahnTeller() {
  const [F, setF] = useState(1.15);
  const [G, setG] = useState(0.18);
  const [temp, setTemp] = useState(4);
  const [isDynamic, setIsDynamic] = useState(false);
  const [distortScale, setDistortScale] = useState(1.4);
  const [preset, setPreset] = useState("static_jt");
  const [theoryTab, setTheoryTab] = useState("hamiltonian");

  const [pos, setPos] = useState({ qx: 1.38, qy: 0.0 });
  const posRef = useRef({ qx: 1.38, qy: 0.0 });
  const velRef = useRef({ vx: 0, vy: 0 });
  const trailRef = useRef([]);
  const avgPosRef = useRef({ qx: 1.38, qy: 0.0 });

  const potCanvasRef = useRef(null);
  const latticeCanvasRef = useRef(null);
  const levelCanvasRef = useRef(null);
  const isDraggingRef = useRef(false);

  const applyPreset = (mode) => {
    setPreset(mode);
    trailRef.current = [];
    velRef.current = { vx: 0, vy: 0 };

    if (mode === "ground") {
      setF(0.0);
      setG(0.0);
      setTemp(10);
      setIsDynamic(false);
      const p = { qx: 0.0, qy: 0.0 };
      posRef.current = p;
      avgPosRef.current = p;
      setPos(p);
    } else if (mode === "static_jt") {
      const fVal = 1.15;
      const gVal = 0.18;
      setF(fVal);
      setG(gVal);
      setTemp(4);
      setIsDynamic(false);
      const r0 = fVal / (K_SPRING - 2 * gVal);
      const p = { qx: r0, qy: 0.0 };
      posRef.current = p;
      avgPosRef.current = p;
      setPos(p);
    } else if (mode === "dynamic_jt") {
      setF(1.15);
      setG(0.18);
      setTemp(250);
      setIsDynamic(true);
    }
  };

  // 動的JTシミュレーション (ランジュバン動力学)
  useEffect(() => {
    if (!isDynamic) return;
    let animId;
    const dt = 0.045;
    const gamma = 1.35;

    const step = () => {
      for (let s = 0; s < 4; s++) {
        const { qx, qy } = posRef.current;
        const { vx, vy } = velRef.current;
        const { fx, fy } = calcPotentialAndState(qx, qy, F, G);

        const u1 = Math.max(1e-7, Math.random());
        const u2 = Math.random();
        const z1 = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
        const z2 = Math.sqrt(-2 * Math.log(u1)) * Math.sin(2 * Math.PI * u2);

        const kT = (temp / 300) * 0.42;
        const sigma = Math.sqrt((2 * gamma * kT) / dt);

        const ax = fx - gamma * vx + sigma * z1;
        const ay = fy - gamma * vy + sigma * z2;

        const nvx = vx + ax * dt;
        const nvy = vy + ay * dt;
        let nqx = qx + nvx * dt;
        let nqy = qy + nvy * dt;

        const r = Math.hypot(nqx, nqy);
        if (r > 2.6) {
          nqx = (nqx / r) * 2.6;
          nqy = (nqy / r) * 2.6;
        }

        posRef.current = { qx: nqx, qy: nqy };
        velRef.current = { vx: nvx, vy: nvy };

        avgPosRef.current = {
          qx: avgPosRef.current.qx * 0.992 + nqx * 0.008,
          qy: avgPosRef.current.qy * 0.992 + nqy * 0.008,
        };
      }

      trailRef.current.push({ ...posRef.current });
      if (trailRef.current.length > 90) trailRef.current.shift();

      setPos({ ...posRef.current });
      animId = requestAnimationFrame(step);
    };

    animId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(animId);
  }, [isDynamic, F, G, temp]);

  // 1. ポテンシャル曲面 & 配置空間 (Qx, Qy) の描画
  useEffect(() => {
    const canvas = potCanvasRef.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    const w = parent.clientWidth;
    const h = parent.clientHeight;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = w * dpr;
    canvas.height = h * dpr;

    const ctx = canvas.getContext("2d");
    ctx.scale(dpr, dpr);

    const cx = w * 0.5;
    const cy = h * 0.52;
    const scale = Math.min(w, h) * 0.21;

    ctx.clearRect(0, 0, w, h);

    // 2Dポテンシャルヒートマップ
    const gridN = 64;
    const maxQ = 2.05;
    const cellW = (2 * maxQ * scale) / gridN;
    const eJT = F > 0 ? (F * F) / (2 * Math.max(0.2, K_SPRING - 2 * G)) : 0;

    for (let ix = 0; ix < gridN; ix++) {
      for (let iy = 0; iy < gridN; iy++) {
        const qx = -maxQ + ((ix + 0.5) / gridN) * 2 * maxQ;
        const qy = maxQ - ((iy + 0.5) / gridN) * 2 * maxQ;
        const { vMinus, rho } = calcPotentialAndState(qx, qy, F, G);
        if (rho > maxQ) continue;

        const norm = Math.max(0, Math.min(1, (vMinus + eJT) / (eJT + 0.85)));
        const rCol = Math.round(15 + (1 - norm) * 20);
        const gCol = Math.round(23 + Math.pow(1 - norm, 1.5) * 145);
        const bCol = Math.round(42 + Math.pow(1 - norm, 1.1) * 185);

        ctx.fillStyle = `rgb(${rCol},${gCol},${bCol})`;
        ctx.fillRect(
          cx + qx * scale - cellW * 0.55,
          cy - qy * scale - cellW * 0.55,
          cellW * 1.1,
          cellW * 1.1
        );
      }
    }

    // 座標軸グリッド
    ctx.strokeStyle = "rgba(148, 163, 184, 0.22)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - maxQ * scale, cy);
    ctx.lineTo(cx + maxQ * scale, cy);
    ctx.moveTo(cx, cy - maxQ * scale);
    ctx.lineTo(cx, cy + maxQ * scale);
    ctx.stroke();

    // 3つの極小井戸
    const wellAngles = [0, (2 * Math.PI) / 3, (4 * Math.PI) / 3];
    const wellLabels = ["井戸1 (C1)", "井戸2 (C2)", "井戸3 (C3)"];
    const rMin = F > 0 ? F / Math.max(0.25, K_SPRING - 2 * G) : 0;

    wellAngles.forEach((ang, idx) => {
      ctx.strokeStyle = "rgba(56, 189, 248, 0.25)";
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(ang) * maxQ * scale * 0.95, cy - Math.sin(ang) * maxQ * scale * 0.95);
      ctx.stroke();
      ctx.setLineDash([]);

      if (F > 0.05) {
        const wx = cx + Math.cos(ang) * rMin * scale;
        const wy = cy - Math.sin(ang) * rMin * scale;
        ctx.fillStyle = "rgba(52, 211, 153, 0.85)";
        ctx.beginPath();
        ctx.arc(wx, wy, 4.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "rgba(167, 243, 208, 0.9)";
        ctx.font = "10px sans-serif";
        ctx.fillText(wellLabels[idx], wx + (idx === 0 ? -18 : -32), wy + (idx === 1 ? -8 : 15));
      }
    });

    // メキシカンハットの谷底リング
    if (F > 0.05) {
      ctx.strokeStyle = "rgba(52, 211, 153, 0.35)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(cx, cy, rMin * scale, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 原点: 円錐交差 (C3v)
    ctx.fillStyle = "#f43f5e";
    ctx.beginPath();
    ctx.arc(cx, cy, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fda4af";
    ctx.font = "10px sans-serif";
    ctx.fillText("C3v (円錐交差)", cx + 7, cy - 6);

    // 動的モード軌跡
    if (isDynamic && trailRef.current.length > 1) {
      ctx.beginPath();
      trailRef.current.forEach((pt, i) => {
        const px = cx + pt.qx * scale;
        const py = cy - pt.qy * scale;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.strokeStyle = "rgba(250, 204, 21, 0.45)";
      ctx.lineWidth = 1.8;
      ctx.stroke();

      const ax = cx + avgPosRef.current.qx * scale;
      const ay = cy - avgPosRef.current.qy * scale;
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(ax - 6, ay);
      ctx.lineTo(ax + 6, ay);
      ctx.moveTo(ax, ay - 6);
      ctx.lineTo(ax, ay + 6);
      ctx.stroke();
    }

    // 現在の状態点 (ドラッグ可能ハンドル)
    const curX = cx + pos.qx * scale;
    const curY = cy - pos.qy * scale;
    ctx.fillStyle = "#facc15";
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(curX, curY, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 軸ラベル
    ctx.fillStyle = "#94a3b8";
    ctx.font = "10px sans-serif";
    ctx.fillText("Qx (対称伸縮)", w - 74, cy - 6);
    ctx.fillText("Qy (非対称せん断)", cx + 6, 16);
  }, [pos, F, G, isDynamic]);

  // 2. 実空間の結晶歪み (C3v -> C1h) & 電子軌道分布の描画
  useEffect(() => {
    const canvas = latticeCanvasRef.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    const w = parent.clientWidth;
    const h = parent.clientHeight;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = w * dpr;
    canvas.height = h * dpr;

    const ctx = canvas.getContext("2d");
    ctx.scale(dpr, dpr);

    const cx = w * 0.5;
    const cy = h * 0.55;
    const baseR = Math.min(w, h) * 0.27;

    ctx.clearRect(0, 0, w, h);

    const { rho, theta } = calcPotentialAndState(pos.qx, pos.qy, F, G);
    const sym = detectSymmetry(pos.qx, pos.qy);

    const carbonAngles = [-Math.PI / 2, -Math.PI / 2 + (2 * Math.PI) / 3, -Math.PI / 2 + (4 * Math.PI) / 3];
    const modeAngles = [0, (2 * Math.PI) / 3, (4 * Math.PI) / 3];
    const cNames = ["C1", "C2", "C3"];

    // 残存する鏡映面 (C1h)
    if (sym.mirrorIdx >= 0) {
      const mAng = carbonAngles[sym.mirrorIdx];
      ctx.strokeStyle = "rgba(52, 211, 153, 0.45)";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(cx - Math.cos(mAng) * baseR * 1.45, cy - Math.sin(mAng) * baseR * 1.45);
      ctx.lineTo(cx + Math.cos(mAng) * baseR * 1.45, cy + Math.sin(mAng) * baseR * 1.45);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = "#34d399";
      ctx.font = "11px sans-serif";
      ctx.fillText("残存する鏡映面 σv", cx + Math.cos(mAng) * baseR * 1.05 + 8, cy + Math.sin(mAng) * baseR * 1.05);
    }

    // 電子軌道ローブ
    if (rho > 0.03) {
      const orbAngle = -Math.PI / 2 + theta / 2;
      const lobeDist = baseR * 0.42;
      const lobeRx = baseR * 0.42;
      const lobeRy = baseR * 0.24;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(orbAngle);

      const gradPlus = ctx.createRadialGradient(lobeDist, 0, 2, lobeDist, 0, lobeRx);
      gradPlus.addColorStop(0, "rgba(56, 189, 248, 0.55)");
      gradPlus.addColorStop(1, "rgba(56, 189, 248, 0.0)");
      ctx.fillStyle = gradPlus;
      ctx.beginPath();
      ctx.ellipse(lobeDist, 0, lobeRx, lobeRy, 0, 0, Math.PI * 2);
      ctx.fill();

      const gradMinus = ctx.createRadialGradient(-lobeDist, 0, 2, -lobeDist, 0, lobeRx);
      gradMinus.addColorStop(0, "rgba(244, 63, 94, 0.50)");
      gradMinus.addColorStop(1, "rgba(244, 63, 94, 0.0)");
      ctx.fillStyle = gradMinus;
      ctx.beginPath();
      ctx.ellipse(-lobeDist, 0, lobeRx, lobeRy, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    } else {
      const gradIso = ctx.createRadialGradient(cx, cy, 4, cx, cy, baseR * 0.65);
      gradIso.addColorStop(0, "rgba(168, 85, 247, 0.42)");
      gradIso.addColorStop(1, "rgba(168, 85, 247, 0.0)");
      ctx.fillStyle = gradIso;
      ctx.beginPath();
      ctx.arc(cx, cy, baseR * 0.65, 0, Math.PI * 2);
      ctx.fill();
    }

    // 平衡位置 (C3v) の基準三角形
    const eqPts = carbonAngles.map((a) => ({
      x: cx + Math.cos(a) * baseR,
      y: cy + Math.sin(a) * baseR,
    }));
    ctx.strokeStyle = "rgba(148, 163, 184, 0.25)";
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    eqPts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.stroke();
    ctx.setLineDash([]);

    // 歪み後の炭素原子位置
    const amp = baseR * 0.22 * distortScale;
    const distPts = carbonAngles.map((cAng, i) => {
      const mAng = modeAngles[i];
      const dr = (pos.qx * Math.cos(mAng) + pos.qy * Math.sin(mAng)) * amp;
      const dt = (-pos.qx * Math.sin(mAng) + pos.qy * Math.cos(mAng)) * amp * 0.65;

      const erx = Math.cos(cAng);
      const ery = Math.sin(cAng);
      const etx = -Math.sin(cAng);
      const ety = Math.cos(cAng);

      return {
        x: cx + Math.cos(cAng) * baseR + dr * erx + dt * etx,
        y: cy + Math.sin(cAng) * baseR + dr * ery + dt * ety,
      };
    });

    // 三角形の辺
    for (let i = 0; i < 3; i++) {
      const p1 = distPts[i];
      const p2 = distPts[(i + 1) % 3];
      const d = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      const eqD = Math.sqrt(3) * baseR;
      const stretch = (d - eqD) / eqD;

      ctx.strokeStyle =
        Math.abs(stretch) < 0.015
          ? "rgba(226, 232, 240, 0.6)"
          : stretch > 0
          ? "rgba(251, 146, 60, 0.85)"
          : "rgba(56, 189, 248, 0.85)";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    }

    // 中央の空孔 (V) と奥の窒素 (N)
    ctx.strokeStyle = "rgba(148, 163, 184, 0.45)";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([2, 2]);
    ctx.beginPath();
    ctx.arc(cx, cy, 13, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "#cbd5e1";
    ctx.font = "10px sans-serif";
    ctx.fillText("V (空孔) / 奥にN", cx - 34, cy + 25);

    // 3つの炭素原子
    distPts.forEach((p, i) => {
      const eq = eqPts[i];
      if (Math.hypot(p.x - eq.x, p.y - eq.y) > 2) {
        ctx.strokeStyle = "#facc15";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(eq.x, eq.y);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
      }

      ctx.fillStyle = "#334155";
      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#f8fafc";
      ctx.font = "bold 11px sans-serif";
      ctx.fillText(cNames[i], p.x - 7, p.y + 4);
    });
  }, [pos, F, G, distortScale]);

  // 3. エネルギー準位分裂図 (E -> E- + E+) の描画
  useEffect(() => {
    const canvas = levelCanvasRef.current;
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

    const { rho, vMinus, vPlus } = calcPotentialAndState(pos.qx, pos.qy, F, G);
    const meVScale = 45;
    const baseY = h * 0.48;
    const pxPerMeV = h * 0.005;

    const yMinus = baseY - vMinus * meVScale * pxPerMeV;
    const yPlus = baseY - vPlus * meVScale * pxPerMeV;

    const leftX = w * 0.1;
    const midX = w * 0.4;
    const rightX = w * 0.56;
    const endX = w * 0.82;

    ctx.strokeStyle = "#a855f7";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(leftX, baseY);
    ctx.lineTo(midX, baseY);
    ctx.stroke();

    ctx.fillStyle = "#d8b4fe";
    ctx.font = "11px sans-serif";
    ctx.fillText("縮退準位 3E (Ex, Ey)", leftX, baseY - 8);
    ctx.fillStyle = "#94a3b8";
    ctx.font = "10px sans-serif";
    ctx.fillText("対称配置 (C3v)", leftX, baseY + 14);

    ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
    ctx.lineWidth = 1.2;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(midX, baseY);
    ctx.lineTo(rightX, yPlus);
    ctx.moveTo(midX, baseY);
    ctx.lineTo(rightX, yMinus);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle = "#f43f5e";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(rightX, yPlus);
    ctx.lineTo(endX, yPlus);
    ctx.stroke();
    ctx.fillStyle = "#fda4af";
    ctx.font = "11px sans-serif";
    ctx.fillText("上側状態 E+", rightX, yPlus - 6);

    ctx.strokeStyle = "#34d399";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(rightX, yMinus);
    ctx.lineTo(endX, yMinus);
    ctx.stroke();
    ctx.fillStyle = "#6ee7b7";
    ctx.font = "11px sans-serif";
    ctx.fillText("安定化状態 E-", rightX, yMinus + 14);

    if (rho > 0.05 && Math.abs(yMinus - baseY) > 6) {
      const arrowX = endX - 10;
      ctx.strokeStyle = "#facc15";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(arrowX, baseY);
      ctx.lineTo(arrowX, yMinus);
      ctx.stroke();

      const gainMeV = (-vMinus * meVScale).toFixed(1);
      ctx.fillStyle = "#fef08a";
      ctx.font = "bold 10px sans-serif";
      ctx.fillText(`ΔE = -${gainMeV} meV`, rightX, (baseY + yMinus) / 2 + 3);
    }

    const kBTMeV = (temp / 300) * 25.8;
    const yThermal = yMinus - kBTMeV * pxPerMeV;
    if (temp > 15) {
      ctx.strokeStyle = "rgba(251, 146, 60, 0.75)";
      ctx.lineWidth = 1.2;
      ctx.setLineDash([2, 2]);
      ctx.beginPath();
      ctx.moveTo(rightX, yThermal);
      ctx.lineTo(endX, yThermal);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#fdba74";
      ctx.font = "10px sans-serif";
      ctx.fillText(`kBT ≈ ${kBTMeV.toFixed(1)} meV`, endX + 4, yThermal + 3);
    }
  }, [pos, F, G, temp]);

  const updatePosFromPointer = useCallback((e) => {
    const canvas = potCanvasRef.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    const w = parent.clientWidth;
    const h = parent.clientHeight;
    const cx = w * 0.5;
    const cy = h * 0.52;
    const scale = Math.min(w, h) * 0.21;

    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    const x = clientX - rect.left;
    const y = clientY - rect.top;

    let qx = (x - cx) / scale;
    let qy = -(y - cy) / scale;
    const r = Math.hypot(qx, qy);
    if (r > 2.0) {
      qx = (qx / r) * 2.0;
      qy = (qy / r) * 2.0;
    }
    const next = { qx, qy };
    posRef.current = next;
    avgPosRef.current = next;
    velRef.current = { vx: 0, vy: 0 };
    trailRef.current = [];
    setPos(next);
  }, []);

  const symNow = detectSymmetry(pos.qx, pos.qy);
  const symAvg = isDynamic ? detectSymmetry(avgPosRef.current.qx, avgPosRef.current.qy) : symNow;
  const eJTMeV = F > 0 ? ((F * F) / (2 * Math.max(0.2, K_SPRING - 2 * G))) * 45 : 0;
  const barrierMeV =
    F > 0 && G > 0
      ? ((F * F) / (2 * (K_SPRING - 2 * G)) - (F * F) / (2 * (K_SPRING + 2 * G))) * 45
      : 0;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4 md:p-5 font-sans select-none">
      <div className="max-w-6xl mx-auto space-y-4">
        {/* ヘッダー & 物理状態プリセット */}
        <header className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 border-b border-slate-800 pb-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 text-xs font-semibold rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                E ⊗ e 振電相互作用
              </span>
              <h1 className="text-lg md:text-xl font-bold tracking-tight text-white">
                NV⁻中心のヤーン・テラー効果シミュレーター
              </h1>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              励起状態（³E）の軌道縮退が格子歪み（C3v → C1h）によって解ける仕組みと、温度による動的平均化を検証
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              onClick={() => applyPreset("ground")}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                preset === "ground"
                  ? "bg-purple-600 text-white"
                  : "bg-slate-800 text-slate-300 hover:bg-slate-700"
              }`}
            >
              1. 基底状態 ³A₂ (JTなし)
            </button>
            <button
              onClick={() => applyPreset("static_jt")}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                preset === "static_jt"
                  ? "bg-emerald-600 text-white"
                  : "bg-slate-800 text-slate-300 hover:bg-slate-700"
              }`}
            >
              2. 励起状態 ³E・低温 (静的JT)
            </button>
            <button
              onClick={() => applyPreset("dynamic_jt")}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                preset === "dynamic_jt"
                  ? "bg-amber-600 text-white"
                  : "bg-slate-800 text-slate-300 hover:bg-slate-700"
              }`}
            >
              3. 励起状態 ³E・高温 (動的JT)
            </button>
          </div>
        </header>

        {/* メイングリッド */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* 左側: ポテンシャル曲面 (Qx, Qy) */}
          <div className="lg:col-span-4 bg-slate-900/80 border border-slate-800 rounded-xl p-3 flex flex-col">
            <div className="flex items-center justify-between mb-1">
              <h2 className="text-sm font-semibold text-slate-200">
                ① 断熱ポテンシャル曲面 V₋(Qx, Qy)
              </h2>
              <span className="text-[11px] text-amber-400">ドラッグで操作可</span>
            </div>
            <p className="text-[11px] text-slate-400 mb-2">
              メキシカンハット型の谷底に2次結合 G による3つの極小井戸が現れます。
            </p>
            <div className="relative w-full h-[360px] bg-slate-950 rounded-lg border border-slate-800/80 overflow-hidden">
              <canvas
                ref={potCanvasRef}
                onMouseDown={(e) => {
                  isDraggingRef.current = true;
                  updatePosFromPointer(e);
                }}
                onMouseMove={(e) => {
                  if (isDraggingRef.current) updatePosFromPointer(e);
                }}
                onMouseUp={() => (isDraggingRef.current = false)}
                onMouseLeave={() => (isDraggingRef.current = false)}
                onTouchStart={(e) => {
                  isDraggingRef.current = true;
                  updatePosFromPointer(e);
                }}
                onTouchMove={(e) => {
                  if (isDraggingRef.current) updatePosFromPointer(e);
                }}
                onTouchEnd={() => (isDraggingRef.current = false)}
                className="w-full h-full cursor-grab active:cursor-grabbing block"
              />
            </div>
            <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400 px-1">
              <span>
                座標: Qx={pos.qx.toFixed(2)}, Qy={pos.qy.toFixed(2)}
              </span>
              {isDynamic && <span className="text-sky-400">＋ 青十字: 時間平均位置</span>}
            </div>
          </div>

          {/* 中央: 実空間格子歪み + エネルギー準位図 */}
          <div className="lg:col-span-5 flex flex-col gap-4">
            {/* 実空間結晶歪み */}
            <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-3 flex flex-col">
              <div className="flex items-center justify-between mb-1">
                <h2 className="text-sm font-semibold text-slate-200">
                  ② 実空間の結晶歪み & 電子軌道分布
                </h2>
                <span className="px-2 py-0.5 text-[11px] font-mono rounded bg-slate-800 text-emerald-400 border border-slate-700">
                  瞬間対称性: {symNow.group}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mb-2">
                [111]軸投影。歪みに応じて縮退していた Ex/Ey 電子雲（青/赤）が分極します。
              </p>
              <div className="relative w-full h-[230px] bg-slate-950 rounded-lg border border-slate-800/80 overflow-hidden">
                <canvas ref={latticeCanvasRef} className="w-full h-full block" />
              </div>
            </div>

            {/* エネルギー準位分裂図 */}
            <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-3">
              <div className="flex items-center justify-between mb-1">
                <h2 className="text-sm font-semibold text-slate-200">
                  ③ 軌道エネルギー準位の分裂
                </h2>
                <span className="text-[11px] text-slate-400">
                  EJT ≈ {eJTMeV.toFixed(1)} meV / 障壁 ≈ {barrierMeV.toFixed(1)} meV
                </span>
              </div>
              <div className="relative w-full h-[130px] bg-slate-950 rounded-lg border border-slate-800/80 overflow-hidden">
                <canvas ref={levelCanvasRef} className="w-full h-full block" />
              </div>
            </div>
          </div>

          {/* 右側: コントロール & 要点メモ */}
          <div className="lg:col-span-3 bg-slate-900/80 border border-slate-800 rounded-xl p-4 flex flex-col justify-between space-y-3">
            <div className="space-y-3">
              <h2 className="text-sm font-semibold text-white border-b border-slate-800 pb-2">
                パラメータ制御
              </h2>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-300">線形JT結合 F</span>
                  <span className="font-mono text-sky-400">{F.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="1.6"
                  step="0.05"
                  value={F}
                  onChange={(e) => {
                    setPreset("custom");
                    setF(parseFloat(e.target.value));
                  }}
                  className="w-full accent-sky-500 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-300">2次JT結合 G (3回異方性)</span>
                  <span className="font-mono text-emerald-400">{G.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="0.32"
                  step="0.01"
                  value={G}
                  onChange={(e) => {
                    setPreset("custom");
                    setG(parseFloat(e.target.value));
                  }}
                  className="w-full accent-emerald-500 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-300">格子温度 T</span>
                  <span className="font-mono text-amber-400">{temp} K</span>
                </div>
                <input
                  type="range"
                  min="4"
                  max="300"
                  step="2"
                  value={temp}
                  onChange={(e) => setTemp(parseInt(e.target.value, 10))}
                  className="w-full accent-amber-500 cursor-pointer"
                />
              </div>

              <div className="pt-0.5">
                <button
                  onClick={() => {
                    trailRef.current = [];
                    setIsDynamic((v) => !v);
                  }}
                  className={`w-full py-2 px-3 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    isDynamic
                      ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                      : "bg-slate-800 text-slate-200 hover:bg-slate-700 border border-slate-700"
                  }`}
                >
                  {isDynamic ? "⏸ 熱ホッピング（動的JT）を一時停止" : "▶ 熱ホッピング（動的JT）を再生"}
                </button>
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-400">原子変位の強調倍率</span>
                  <span className="font-mono text-slate-300">×{distortScale.toFixed(1)}</span>
                </div>
                <input
                  type="range"
                  min="0.5"
                  max="2.5"
                  step="0.1"
                  value={distortScale}
                  onChange={(e) => setDistortScale(parseFloat(e.target.value))}
                  className="w-full accent-slate-400 cursor-pointer"
                />
              </div>
            </div>

            {/* 状態モニター & 観察ガイド */}
            <div className="bg-slate-950/90 border border-slate-800 rounded-lg p-3 text-xs space-y-2 leading-relaxed">
              <div className="flex items-center justify-between text-[11px] border-b border-slate-800 pb-1.5">
                <span className="text-slate-400">時間平均の対称性:</span>
                <span className="font-mono font-semibold text-sky-400">{symAvg.group}</span>
              </div>
              <p className="text-slate-300">
                <strong className="text-emerald-400">観察ポイント（ベリー位相）：</strong>
                <br />
                左のポテンシャル図で黄色い点を掴み、中心の赤い点（C₃ᵥ）の周りを<strong>ぐるっと1周</strong>回してみてください。電子雲の青と赤の向きが反転（位相 π 変化）します。
              </p>
              <p className="text-slate-400">
                <strong className="text-slate-200">代表的な物性値（NV⁻）：</strong>
                <br />
                E<sub>JT</sub> ≈ 25–40 meV / フォノン ħω<sub>e</sub> ≈ 65 meV / 障壁 ΔV ≈ 5–15 meV
              </p>
            </div>
          </div>
        </div>

        {/* 下部: 理論解説・物理的解釈セクション */}
        <section className="bg-slate-900/80 border border-slate-800 rounded-xl p-4 md:p-5 select-text">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-800 pb-3 mb-4">
            <h2 className="text-sm md:text-base font-bold text-white">
              理論的背景と物理的解釈（NV⁻中心の E ⊗ e ヤーン・テラー効果）
            </h2>
            <div className="flex flex-wrap gap-1.5">
              <button
                onClick={() => setTheoryTab("hamiltonian")}
                className={`px-3 py-1 rounded-md text-xs font-medium transition cursor-pointer ${
                  theoryTab === "hamiltonian"
                    ? "bg-sky-600 text-white"
                    : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                }`}
              >
                ① 群論と有効ハミルトニアン
              </button>
              <button
                onClick={() => setTheoryTab("berry")}
                className={`px-3 py-1 rounded-md text-xs font-medium transition cursor-pointer ${
                  theoryTab === "berry"
                    ? "bg-emerald-600 text-white"
                    : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                }`}
              >
                ② ポテンシャル曲面とベリー位相
              </button>
              <button
                onClick={() => setTheoryTab("experiment")}
                className={`px-3 py-1 rounded-md text-xs font-medium transition cursor-pointer ${
                  theoryTab === "experiment"
                    ? "bg-amber-600 text-white"
                    : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                }`}
              >
                ③ 動的JT・Ham縮小因子と実験
              </button>
            </div>
          </div>

          {theoryTab === "hamiltonian" && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs md:text-[13px] text-slate-300 leading-relaxed">
              <div className="space-y-2.5">
                <h3 className="text-sm font-semibold text-sky-400">
                  1. なぜ励起状態 ³E で起き、基底状態 ³A₂ で起きないのか？
                </h3>
                <p>
                  NV⁻中心の対称配置は点群 <strong>C₃ᵥ</strong> に属します。ヤーン・テラーの定理によれば、非線形分子・欠陥において電子状態が軌道縮退しているとき、対称積 <code className="text-slate-200">[Γ × Γ]</code> に含まれる非全対称な基準振動モード（全対称表現 A₁ 以外）と一次の振電相互作用を起こし、対称性を破ってエネルギーを下げます。
                </p>
                <div className="bg-slate-950 border border-slate-800 rounded-lg p-3 font-mono text-xs space-y-1">
                  <div className="text-emerald-400">・励起状態 ³E： [E ⊗ E] = A₁ ⊕ E  → e対称モード (Qx, Qy) と一次結合（JT活性）</div>
                  <div className="text-purple-400">・基底状態 ³A₂： [A₂ ⊗ A₂] = A₁  → 非全対称モードと一次結合不可（JT不活性）</div>
                </div>
                <p>
                  励起状態 ³E では、空孔（V）に隣接する3つの炭素原子（C₁, C₂, C₃）の二重縮退した変位モード <strong>(Q<sub>x</sub>, Q<sub>y</sub>)</strong> が、縮退した電子軌道 <strong>(|E<sub>x</sub>⟩, |E<sub>y</sub>⟩)</strong> と強く結合します（<strong>E ⊗ e 問題</strong>）。
                </p>
              </div>

              <div className="space-y-2.5">
                <h3 className="text-sm font-semibold text-sky-400">
                  2. 有効振電ハミルトニアン（2次項まで）
                </h3>
                <p>
                  電子基底 <code className="text-slate-200">{`{|Eₓ⟩, |Eᵧ⟩}`}</code> に対する有効ハミルトニアンは、パウリ行列（σ<sub>z</sub>, σ<sub>x</sub>）を用いて次のように書けます。
                </p>
                <div className="bg-slate-950 border border-slate-800 rounded-lg p-3 font-mono text-xs text-slate-200 overflow-x-auto leading-loose">
                  <div>H<sub>JT</sub> = ½K(Q<sub>x</sub>² + Q<sub>y</sub>²) I + F(-Q<sub>x</sub> σ<sub>z</sub> + Q<sub>y</sub> σ<sub>x</sub>) + G[(Q<sub>x</sub>² - Q<sub>y</sub>²)σ<sub>z</sub> + 2Q<sub>x</sub>Q<sub>y</sub> σ<sub>x</sub>]</div>
                </div>
                <ul className="list-disc list-inside space-y-1 text-slate-300">
                  <li>
                    <strong className="text-white">K（弾性定数）</strong>：C₃ᵥ 対称配置へ戻そうとする格子の調和復元力。
                  </li>
                  <li>
                    <strong className="text-sky-400">F（線形JT結合）</strong>：歪みに比例して軌道縮退を分裂させ、エネルギーを <code className="text-slate-200">E<sub>JT</sub> ≈ F²/(2K)</code> だけ利得させます。
                  </li>
                  <li>
                    <strong className="text-emerald-400">G（2次JT結合）</strong>：3回対称性に由来する異方性項。連続的な谷底を3つの極小井戸へ分割します。
                  </li>
                </ul>
              </div>
            </div>
          )}

          {theoryTab === "berry" && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs md:text-[13px] text-slate-300 leading-relaxed">
              <div className="space-y-2.5">
                <h3 className="text-sm font-semibold text-emerald-400">
                  1. メキシカンハット型ポテンシャルと3つの C₁ₕ 井戸
                </h3>
                <p>
                  極座標 <code className="text-slate-200">Q<sub>x</sub> = ρ cos φ, Q<sub>y</sub> = ρ sin φ</code> を導入すると、上下2枚の断熱ポテンシャルエネルギー曲面（APES）の固有値は次式で与えられます。
                </p>
                <div className="bg-slate-950 border border-slate-800 rounded-lg p-3 font-mono text-xs text-slate-200 overflow-x-auto leading-loose">
                  <div>V<sub>±</sub>(ρ, φ) = ½Kρ² ± ρ√(F² - 2FGρ cos 3φ + G²ρ²)</div>
                </div>
                <p>
                  <code className="text-slate-200">G = 0</code>（線形結合のみ）ではエネルギーが方位角 φ に依存せず、円周状の連続縮退（<strong>メキシカンハット型ポテンシャル</strong>）となります。現実の結晶では <code className="text-slate-200">G &gt; 0</code> により <code className="text-slate-200">cos 3φ</code> の変調が加わり、<strong>φ = 0, 2π/3, 4π/3</strong> の3方向にエネルギー極小（C₁ → C₂ → C₃ のいずれか1つの炭素のみが対称軸上に残る <strong>C₁ₕ 対称性</strong>）が現れます。
                </p>
              </div>

              <div className="space-y-2.5">
                <h3 className="text-sm font-semibold text-emerald-400">
                  2. 円錐交差と幾何学的位相（ベリー位相 γ = π）
                </h3>
                <p>
                  原点 <code className="text-slate-200">ρ = 0</code> では上下2枚のポテンシャル面が円錐状に一点で接しており（<strong>円錐交差：Conical Intersection</strong>）、断熱近似が破綻する特異点となっています。
                </p>
                <div className="bg-slate-950 border border-slate-800 rounded-lg p-3 font-mono text-xs text-slate-200 leading-loose">
                  <div>|ψ<sub>-</sub>(φ)⟩ = cos(φ/2)|E<sub>x</sub>⟩ + sin(φ/2)|E<sub>y</sub>⟩  （G → 0 の極限）</div>
                </div>
                <p>
                  この式から、格子歪みが円錐交差の周りを1周（<code className="text-slate-200">φ : 0 → 2π</code>）すると、偏角が <code className="text-slate-200">φ/2 : 0 → π</code> と変化し、<strong>電子波動関数の符号が反転（|ψ<sub>-</sub>⟩ → -|ψ<sub>-</sub>⟩）</strong>します。これが<strong>ベリー位相 π</strong> であり、全波動関数の一価性を保つため、振電状態の擬角運動量量子数が半整数（j = ±1/2, ±3/2, ...）をとるという特徴的な量子効果を生みます。
                </p>
              </div>
            </div>
          )}

          {theoryTab === "experiment" && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs md:text-[13px] text-slate-300 leading-relaxed">
              <div className="space-y-2.5">
                <h3 className="text-sm font-semibold text-amber-400">
                  1. Hamの縮小因子とスピン軌道相互作用の抑制
                </h3>
                <p>
                  NV⁻中心では、ヤーン・テラー安定化エネルギー（<code className="text-slate-200">E<sub>JT</sub> ≈ 25–40 meV</code>）と e 対称フォノンエネルギー（<code className="text-slate-200">ħω<sub>e</sub> ≈ 65–70 meV</code>）が同程度の大きさを持つ<strong>動的ヤーン・テラー領域</strong>（<code className="text-slate-200">E<sub>JT</sub> / ħω<sub>e</sub> ~ 0.5</code>）にあります。
                </p>
                <p>
                  このため電子軌道は格子振動の衣をまとった「振電状態（vibronic state）」を形成し、純粋な電子軌道角運動量演算子 L<sub>z</sub> の行列要素が<strong>Hamの縮小因子（Ham reduction factor）</strong>によって指数関数的に減少します。
                </p>
                <div className="bg-slate-950 border border-slate-800 rounded-lg p-3 font-mono text-xs text-slate-200">
                  <div>p = ⟨ψ<sub>vib</sub>|L<sub>z</sub>|ψ<sub>vib</sub>⟩ / ⟨E|L<sub>z</sub>|E⟩ ≈ exp(-3E<sub>JT</sub> / ħω<sub>e</sub>) ≈ 0.15 – 0.3</div>
                </div>
                <p className="text-slate-400">
                  ※ これにより、NV⁻中心の励起状態 ³E における実効的なスピン軌道相互作用（λ<sub>SO</sub> ≈ 5.3 GHz）は、単純な第一原理計算の電子値よりも大幅に小さく観測されます。
                </p>
              </div>

              <div className="space-y-2.5">
                <h3 className="text-sm font-semibold text-amber-400">
                  2. 温度による振る舞いの違い（PLE分光 vs 室温ODMR）
                </h3>
                <ul className="space-y-2">
                  <li className="bg-slate-950/80 border border-slate-800 rounded-lg p-2.5">
                    <strong className="text-sky-400">極低温（T ≲ 10 K）での共鳴励起分光（PLE）：</strong>
                    <br />
                    熱エネルギー <code className="text-slate-200">k<sub>B</sub>T</code> が小さいためホッピングが抑制され、結晶中のわずかな局所歪み（strain）が3つの井戸の縮退を解きます。その結果、零フォノン線（637 nm）の ³E 状態が <strong>E<sub>x</sub> と E<sub>y</sub> の2本に分裂</strong>して観測されます（スピン-フォトン量子もつれ生成などに利用）。
                  </li>
                  <li className="bg-slate-950/80 border border-slate-800 rounded-lg p-2.5">
                    <strong className="text-amber-400">室温（T = 300 K, k<sub>B</sub>T ≈ 25.8 meV）での動的平均化：</strong>
                    <br />
                    熱エネルギーが井戸間障壁（<code className="text-slate-200">ΔV ≈ 5–15 meV</code>）を上回り、3つの C₁ₕ 配置間をピコ秒オーダーで高速ホッピングします。時間平均では元の <strong>C₃ᵥ 対称性が回復</strong>し、励起状態のゼロ磁場分裂（D<sub>es</sub> ≈ 1.42 GHz）が単一の等方的な値として観測されます。
                  </li>
                </ul>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}