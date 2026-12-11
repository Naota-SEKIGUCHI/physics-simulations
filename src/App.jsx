import { useState } from "react";
import { SIMULATIONS } from "./registry";

export default function App() {
  const [copiedId, setCopiedId] = useState(null);
  const simId = new URLSearchParams(window.location.search).get("sim");
  const activeSim = SIMULATIONS.find((s) => s.id === simId);

  // ?sim=xxx 指定時は教材単体を表示（esaのiframe埋め込み用）
  if (activeSim) {
    const SimComponent = activeSim.component;
    return <SimComponent />;
  }

  // パラメータなし時は教材一覧ポータルを表示
  const copyEmbedCode = (sim) => {
    const baseUrl = window.location.origin + window.location.pathname;
    const embedUrl = `${baseUrl}?sim=${sim.id}`;
    const html = `<iframe src="${embedUrl}" width="100%" height="${sim.height || 720}" style="border: 1px solid #e2e8f0; border-radius: 8px;"></iframe>`;
    navigator.clipboard.writeText(html);
    setCopiedId(sim.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-8">
      <div className="max-w-4xl mx-auto">
        <header className="mb-8 border-b border-slate-800 pb-4">
          <h1 className="text-2xl font-bold tracking-tight">Physics Simulations</h1>
          <p className="text-sm text-slate-400 mt-1">
            インタラクティブ教材一覧 — 各カードの「esa用iframeをコピー」で記事へ直接埋め込めます
          </p>
        </header>

        <div className="grid gap-4 md:grid-cols-2">
          {SIMULATIONS.map((sim) => (
            <div
              key={sim.id}
              className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 flex flex-col justify-between"
            >
              <div>
                <div className="flex flex-wrap gap-1.5 mb-3">
                  {(Array.isArray(sim.category) ? sim.category : [sim.category])
                    .filter(Boolean)
                    .map((tag) => (
                      <span
                        key={tag}
                        className="inline-block text-xs font-medium px-2.5 py-0.5 rounded-full bg-sky-500/10 text-sky-400 border border-sky-500/20"
                      >
                        {tag}
                      </span>
                    ))}
                </div>
                <h2 className="text-lg font-semibold text-white">{sim.title}</h2>
                <p className="text-sm text-slate-400 mt-1.5 leading-relaxed">{sim.description}</p>
              </div>

              <div className="flex items-center gap-2 mt-5 pt-4 border-t border-slate-800/80">
                <a
                  href={`?sim=${sim.id}`}
                  className="px-3.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-sm font-medium text-white transition"
                >
                  開く
                </a>
                <button
                  onClick={() => copyEmbedCode(sim)}
                  className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-sm text-slate-200 transition cursor-pointer"
                >
                  {copiedId === sim.id ? "コピー完了！" : "esa用iframeをコピー"}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}