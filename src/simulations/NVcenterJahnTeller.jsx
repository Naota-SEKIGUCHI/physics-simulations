import React, { useState, useEffect, useRef, useCallback } from "react";

// NV- 励起状態 (3E) E⊗e ヤーン・テラー効果シミュレーター（esa埋め込み幅最適化版）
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

  let theta = 0;
  if (R > 1e-6) {
    theta = Math.atan2(-B, -A);
  }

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

function detectSymmetry(qx, qy) {
  const rho = Math.hypot(qx, qy);
  if (rho < 0.08) return { group: "C3v", label: "高い対称性（3回軸・鏡映面3枚）", mirrorIdx: -1 };

  const phi = Math.atan2(qy, qx);
  const mirrorAngles = [0, Math.PI / 3, (2 * Math.PI) / 3, Math.PI, -(2 * Math.PI) / 3, -Math.PI / 3];
  for (let i = 0; i < mirrorAngles.length; i++) {
    let diff = Math.abs(phi - mirrorAngles[i]);
    if (diff > Math.PI) diff = 2 * Math.PI - diff;
    if (diff < 0.09) {
      return {
        group: "C1h (Cs)",
        label: "対称性の破れ（鏡映面1枚残存）",
        mirrorIdx: i % 3,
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

  // 1. ポテンシャル曲面 V_-(Qx, Qy) の描画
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

    const gridN = 60;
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

    // 座標軸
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
        ctx.arc(wx, wy, 4, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "rgba(167, 243, 208, 0.9)";
        ctx.font = "10px sans-serif";
        const offsetX = idx === 0 ? -24 : -24;
        const offsetY = idx === 1 ? -7 : 14;
        ctx.fillText(wellLabels[idx], wx + offsetX, wy + offsetY);
      }
    });

    if (F > 0.05) {
      ctx.strokeStyle = "rgba(52, 211, 153, 0.35)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(cx, cy, rMin * scale, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 原点: 円錐交差
    ctx.fillStyle = "#f43f5e";
    ctx.beginPath();
    ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fda4af";
    ctx.font = "10px sans-serif";
    ctx.fillText("C3v (円錐交差)", cx + 6, cy - 5);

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
      ctx.lineWidth = 1.6;
      ctx.stroke();

      const ax = cx + avgPosRef.current.qx * scale;
      const ay = cy - avgPosRef.current.qy * scale;
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(ax - 5, ay);
      ctx.lineTo(ax + 5, ay);
      ctx.moveTo(ax, ay - 5);
      ctx.lineTo(ax, ay + 5);
      ctx.stroke();
    }

    // ドラッグハンドル
    const curX = cx + pos.qx * scale;
    const curY = cy - pos.qy * scale;
    ctx.fillStyle = "#facc15";
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(curX, curY, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 軸ラベル
    ctx.fillStyle = "#94a3b8";
    ctx.font = "10px sans-serif";
    ctx.fillText("Qx", w - 22, cy - 5);
    ctx.fillText("Qy", cx + 6, 14);
  }, [pos, F, G, isDynamic]);

  // 2. 実空間の結晶歪み & 電子軌道分布の描画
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

    // 残存する鏡映面
    if (sym.mirrorIdx >= 0) {
      const mAng = carbonAngles[sym.mirrorIdx];
      ctx.strokeStyle = "rgba(52, 211, 153, 0.45)";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(cx - Math.cos(mAng) * baseR * 1.4, cy - Math.sin(mAng) * baseR * 1.4);
      ctx.lineTo(cx + Math.cos(mAng) * baseR * 1.4, cy + Math.sin(mAng) * baseR * 1.4);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = "#34d399";
      ctx.font = "10px sans-serif";
      ctx.fillText("鏡映面 σv", cx + Math.cos(mAng) * baseR * 1.05 + 6, cy + Math.sin(mAng) * baseR * 1.05);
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

    // 基準三角形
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
    ctx.arc(cx, cy, 12, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "#cbd5e1";
    ctx.font = "10px sans-serif";
    ctx.fillText("V / 奥にN", cx - 22, cy + 23);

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
      ctx.arc(p.x, p.y, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#f8fafc";
      ctx.font = "bold 10px sans-serif";
      ctx.fillText(cNames[i], p.x - 6, p.y + 3.5);
    });
  }, [pos, F, G, distortScale]);

  // 3. エネルギー準位分裂図の描画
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

    const leftX = w * 0.06;
    const midX = w * 0.35;
    const rightX = w * 0.49;
    const endX = w * 0.74;

    ctx.strokeStyle = "#a855f7";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(leftX, baseY);
    ctx.lineTo(midX, baseY);
    ctx.stroke();

    ctx.fillStyle = "#d8b4fe";
    ctx.font = "10px sans-serif";
    ctx.fillText("縮退準位 3E", leftX, baseY - 7);
    ctx.fillStyle = "#94a3b8";
    ctx.fillText("対称 (C3v)", leftX, baseY + 13);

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
    ctx.font = "10px sans-serif";
    ctx.fillText("上側 E+", rightX, yPlus - 5);

    ctx.strokeStyle = "#34d399";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(rightX, yMinus);
    ctx.lineTo(endX, yMinus);
    ctx.stroke();
    ctx.fillStyle = "#6ee7b7";
    ctx.font = "10px sans-serif";
    ctx.fillText("安定化 E-", rightX, yMinus + 13);

    if (rho > 0.05 && Math.abs(yMinus - baseY) > 6) {
      const arrowX = endX - 8;
      ctx.strokeStyle = "#facc15";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(arrowX, baseY);
      ctx.lineTo(arrowX, yMinus);
      ctx.stroke();

      const gainMeV = (-vMinus * meVScale).toFixed(1);
      ctx.fillStyle = "#fef08a";
      ctx.font = "bold 10px sans-serif";
      ctx.fillText(`-${gainMeV} meV`, rightX, (baseY + yMinus) / 2 + 3);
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
      ctx.fillText(`kBT:${kBTMeV.toFixed(0)}meV`, endX + 4, yThermal + 3);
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
    <div className="min-h-screen bg-slate-950 text-slate-100 p-3 sm:p-4 font-sans select-none">
      <div className="max-w-5xl mx-auto space-y-3">
        {/* ヘッダー & プリセット */}
        <header className="flex flex-col gap-2.5 border-b border-slate-800 pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 text-[11px] font-semibold rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                E ⊗ e 振電相互作用
              </span>
              <h1 className="text-base sm:text-lg font-bold tracking-tight text-white">
                NV⁻中心のヤーン・テラー効果シミュレーター
              </h1>
            </div>
            <span className="text-[11px] text-slate-400">
              時間平均の対称性: <strong className="font-mono text-sky-400">{symAvg.group}</strong>
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              onClick={() => applyPreset("ground")}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition cursor-pointer ${
                preset === "ground"
                  ? "bg-purple-600 text-white"
                  : "bg-slate-800 text-slate-300 hover:bg-slate-700"
              }`}
            >
              1. 基底状態 ³A₂ (JTなし)
            </button>
            <button
              onClick={() => applyPreset("static_jt")}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition cursor-pointer ${
                preset === "static_jt"
                  ? "bg-emerald-600 text-white"
                  : "bg-slate-800 text-slate-300 hover:bg-slate-700"
              }`}
            >
              2. 励起状態 ³E・低温 (静的JT)
            </button>
            <button
              onClick={() => applyPreset("dynamic_jt")}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition cursor-pointer ${
                preset === "dynamic_jt"
                  ? "bg-amber-600 text-white"
                  : "bg-slate-800 text-slate-300 hover:bg-slate-700"
              }`}
            >
              3. 励起状態 ³E・高温 (動的JT)
            </button>
          </div>
        </header>

        {/* 上段: ポテンシャル曲面 と 実空間歪み（esaの横幅でも必ず2列並び） */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {/* ① 断熱ポテンシャル曲面 */}
          <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-2.5 flex flex-col">
            <div className="flex items-center justify-between mb-1">
              <h2 className="text-xs sm:text-sm font-semibold text-slate-200">
                ① 断熱ポテンシャル V₋(Qx, Qy)
              </h2>
              <span className="text-[10px] text-amber-400">ドラッグ操作可</span>
            </div>
            <div className="relative w-full h-[245px] bg-slate-950 rounded-lg border border-slate-800/80 overflow-hidden">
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
            <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400 px-0.5">
              <span>
                Qx={pos.qx.toFixed(2)}, Qy={pos.qy.toFixed(2)}
              </span>
              {isDynamic ? (
                <span className="text-sky-400">＋ 青十字: 時間平均</span>
              ) : (
                <span>円錐交差の周りを1周で位相π反転</span>
              )}
            </div>
          </div>

          {/* ② 実空間の結晶歪み & 電子軌道分布 */}
          <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-2.5 flex flex-col">
            <div className="flex items-center justify-between mb-1">
              <h2 className="text-xs sm:text-sm font-semibold text-slate-200">
                ② 実空間の結晶歪み & 軌道分布
              </h2>
              <span className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-slate-800 text-emerald-400 border border-slate-700">
                瞬間: {symNow.group}
              </span>
            </div>
            <div className="relative w-full h-[245px] bg-slate-950 rounded-lg border border-slate-800/80 overflow-hidden">
              <canvas ref={latticeCanvasRef} className="w-full h-full block" />
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400 px-0.5">
              <span>[111]軸投影（青/赤: Ex, Ey 分極）</span>
              <span>{symNow.label}</span>
            </div>
          </div>
        </div>

        {/* 中段: エネルギー準位図 と パラメータ制御（2列並び） */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {/* ③ エネルギー準位分裂図 */}
          <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-2.5 flex flex-col justify-between">
            <div className="flex items-center justify-between mb-1">
              <h2 className="text-xs sm:text-sm font-semibold text-slate-200">
                ③ 軌道エネルギー準位の分裂
              </h2>
              <span className="text-[10px] text-slate-400">
                EJT≈{eJTMeV.toFixed(1)}meV / 障壁≈{barrierMeV.toFixed(1)}meV
              </span>
            </div>
            <div className="relative w-full h-[145px] bg-slate-950 rounded-lg border border-slate-800/80 overflow-hidden">
              <canvas ref={levelCanvasRef} className="w-full h-full block" />
            </div>
          </div>

          {/* パラメータ制御 */}
          <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-3 flex flex-col justify-between space-y-2">
            <div className="grid grid-cols-2 gap-x-3 gap-y-2">
              <div>
                <div className="flex justify-between text-[11px] mb-0.5">
                  <span className="text-slate-300">線形結合 F</span>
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
                <div className="flex justify-between text-[11px] mb-0.5">
                  <span className="text-slate-300">2次結合 G</span>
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
                <div className="flex justify-between text-[11px] mb-0.5">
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

              <div>
                <div className="flex justify-between text-[11px] mb-0.5">
                  <span className="text-slate-400">変位強調倍率</span>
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

            <button
              onClick={() => {
                trailRef.current = [];
                setIsDynamic((v) => !v);
              }}
              className={`w-full py-1.5 px-3 rounded-lg text-xs font-semibold transition cursor-pointer ${
                isDynamic
                  ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                  : "bg-slate-800 text-slate-200 hover:bg-slate-700 border border-slate-700"
              }`}
            >
              {isDynamic ? "⏸ 熱ホッピング（動的JT）を一時停止" : "▶ 熱ホッピング（動的JT）を再生"}
            </button>
          </div>
        </div>

        {/* 下段: 理論解説・物理的解釈セクション */}
        <section className="bg-slate-900/80 border border-slate-800 rounded-xl p-3.5 select-text">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5 mb-3">
            <h2 className="text-xs sm:text-sm font-bold text-white">
              理論的背景と物理的解釈（NV⁻中心の E ⊗ e ヤーン・テラー効果）
            </h2>
            <div className="flex flex-wrap gap-1">
              <button
                onClick={() => setTheoryTab("hamiltonian")}
                className={`px-2.5 py-1 rounded text-[11px] font-medium transition cursor-pointer ${
                  theoryTab === "hamiltonian"
                    ? "bg-sky-600 text-white"
                    : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                }`}
              >
                ① 群論とハミルトニアン
              </button>
              <button
                onClick={() => setTheoryTab("berry")}
                className={`px-2.5 py-1 rounded text-[11px] font-medium transition cursor-pointer ${
                  theoryTab === "berry"
                    ? "bg-emerald-600 text-white"
                    : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                }`}
              >
                ② ポテンシャルとベリー位相
              </button>
              <button
                onClick={() => setTheoryTab("experiment")}
                className={`px-2.5 py-1 rounded text-[11px] font-medium transition cursor-pointer ${
                  theoryTab === "experiment"
                    ? "bg-amber-600 text-white"
                    : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                }`}
              >
                ③ 動的JTと実験観測
              </button>
            </div>
          </div>

          {theoryTab === "hamiltonian" && (
            <div className="space-y-2.5 text-xs text-slate-300 leading-relaxed">
              <p>
                <strong className="text-sky-400">1. なぜ励起状態 ³E で起き、基底状態 ³A₂ で起きないのか？</strong>
                <br />
                NV⁻中心の対称配置は点群 <strong>C₃ᵥ</strong> に属します。軌道縮退状態の対称積 <code className="text-slate-200">[Γ × Γ]</code> に含まれる非全対称振動モードがヤーン・テラー活性となります：
              </p>
              <div className="bg-slate-950 border border-slate-800 rounded-lg p-2.5 font-mono text-[11px] space-y-1">
                <div className="text-emerald-400">・励起状態 ³E： [E ⊗ E] = A₁ ⊕ E  → e対称モード (Qx, Qy) と一次結合（JT活性）</div>
                <div className="text-purple-400">・基底状態 ³A₂： [A₂ ⊗ A₂] = A₁  → 非全対称モードと一次結合不可（JT不活性）</div>
              </div>
              <p>
                <strong className="text-sky-400">2. 有効振電ハミルトニアン（2次項まで）：</strong>
                電子基底 <code className="text-slate-200">{`{|Eₓ⟩, |Eᵧ⟩}`}</code> に対する有効ハミルトニアンは次式で与えられます（K：弾性定数、F：線形JT結合、G：2次JT結合）。
              </p>
              <div className="bg-slate-950 border border-slate-800 rounded-lg p-2.5 font-mono text-[11px] text-slate-200 overflow-x-auto">
                H<sub>JT</sub> = ½K(Q<sub>x</sub>² + Q<sub>y</sub>²) I + F(-Q<sub>x</sub> σ<sub>z</sub> + Q<sub>y</sub> σ<sub>x</sub>) + G[(Q<sub>x</sub>² - Q<sub>y</sub>²)σ<sub>z</sub> + 2Q<sub>x</sub>Q<sub>y</sub> σ<sub>x</sub>]
              </div>
            </div>
          )}

          {theoryTab === "berry" && (
            <div className="space-y-2.5 text-xs text-slate-300 leading-relaxed">
              <p>
                <strong className="text-emerald-400">1. メキシカンハット型ポテンシャルと3つの C₁ₕ 井戸：</strong>
                極座標 <code className="text-slate-200">Q<sub>x</sub> = ρ cos φ, Q<sub>y</sub> = ρ sin φ</code> を用いると断熱ポテンシャル曲面は次式となります。
              </p>
              <div className="bg-slate-950 border border-slate-800 rounded-lg p-2.5 font-mono text-[11px] text-slate-200 overflow-x-auto">
                V<sub>±</sub>(ρ, φ) = ½Kρ² ± ρ√(F² - 2FGρ cos 3φ + G²ρ²)
              </div>
              <p>
                <code className="text-slate-200">G &gt; 0</code> による <code className="text-slate-200">cos 3φ</code> の異方性により、<strong>φ = 0, 2π/3, 4π/3</strong> の3方向に極小井戸（C₁, C₂, C₃ のいずれか1つの炭素のみが対称軸上に残る <strong>C₁ₕ 対称性</strong>）が現れます。
              </p>
              <p>
                <strong className="text-emerald-400">2. 円錐交差とベリー位相（γ = π）：</strong>
                原点 <code className="text-slate-200">ρ = 0</code>（円錐交差）の周りを格子歪みが1周（<code className="text-slate-200">φ : 0 → 2π</code>）すると、下側状態 <code className="text-slate-200">|ψ<sub>-</sub>(φ)⟩ = cos(φ/2)|E<sub>x</sub>⟩ + sin(φ/2)|E<sub>y</sub>⟩</code> の偏角が π だけ変化し、<strong>電子波動関数の符号が反転（|ψ<sub>-</sub>⟩ → -|ψ<sub>-</sub>⟩）</strong>します。
              </p>
            </div>
          )}

          {theoryTab === "experiment" && (
            <div className="space-y-2.5 text-xs text-slate-300 leading-relaxed">
              <p>
                <strong className="text-amber-400">1. Hamの縮小因子（Ham reduction factor）：</strong>
                NV⁻中心では <code className="text-slate-200">E<sub>JT</sub> ≈ 25–40 meV</code> と e 対称フォノンエネルギー <code className="text-slate-200">ħω<sub>e</sub> ≈ 65–70 meV</code> が同程度であるため、電子軌道が格子振動の衣をまとい、軌道角運動量 L<sub>z</sub> の行列要素が指数関数的に縮小します（<code className="text-slate-200">p ≈ exp(-3E<sub>JT</sub>/ħω<sub>e</sub>) ≈ 0.15–0.3</code>）。これにより励起状態のスピン軌道相互作用（λ<sub>SO</sub> ≈ 5.3 GHz）が抑制されます。
              </p>
              <p>
                <strong className="text-amber-400">2. 極低温（PLE分光）vs 室温（ODMR）：</strong>
                極低温（T ≲ 10 K）では3つの井戸の1つに局在し、結晶中の局所歪みによって零フォノン線（637 nm）が <strong>E<sub>x</sub> と E<sub>y</sub> の2本に分裂</strong>します。一方、室温（k<sub>B</sub>T ≈ 25.8 meV）では井戸間障壁（≈ 5–15 meV）を超えて高速ホッピングするため、時間平均では元の <strong>C₃ᵥ 対称性が回復</strong>します。
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}