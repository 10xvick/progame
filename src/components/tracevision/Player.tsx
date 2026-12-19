import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "./tracevision.css";
import { parseInputText, runTrace } from "@/lib/trace/engine";
import type { ProblemSpec } from "@/lib/trace/types";

interface Api {
  load: (trace: unknown, autostart: boolean) => void;
  toast: (m: string) => void;
  destroy: () => void;
}

const short = (v: unknown): string => {
  const t = typeof v === "string" ? JSON.stringify(v) : JSON.stringify(v);
  return t.length > 34 ? t.slice(0, 32) + "…" : t;
};

export default function Player({ spec }: { spec: ProblemSpec }) {
  const api = useRef<Api | null>(null);
  const [ready, setReady] = useState(false);
  const [sel, setSel] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [dock, setDock] = useState<"right" | "left" | "up" | "down">("right");
  const pr = spec.problem;

  const placeholders = useMemo(() => {
    const ex = spec.examples[0]?.input ?? {};
    return Object.fromEntries(spec.inputs.map((i) => [i.name, typeof ex[i.name] === "string" ? (ex[i.name] as string) : JSON.stringify(ex[i.name])]));
  }, [spec]);

  const run = useCallback(
    (input: Record<string, unknown>, autostart: boolean) => {
      try {
        const tr = runTrace(spec, input);
        api.current?.load(tr, autostart);
        setErr(null);
        return tr;
      } catch (e) {
        const msg = (e as Error).message;
        setErr(msg);
        api.current?.toast("Could not build the trace — " + msg.slice(0, 90));
        return null;
      }
    },
    [spec]
  );

  useEffect(() => {
    let dead = false;
    let inst: Api | null = null;
    (async () => {
      const { initTraceVision } = await import("./runtime");
      if (dead) return;
      inst = initTraceVision() as Api;
      api.current = inst;
      setReady(true);
    })();
    return () => {
      dead = true;
      inst?.destroy();
      api.current = null;
      setReady(false);
    };
  }, []);

  useEffect(() => {
    if (ready) run(spec.examples[0].input, false);
  }, [ready, run, spec]);

  const pickExample = (i: number) => {
    setSel(i);
    run(spec.examples[i].input, true);
  };
  const runCustom = () => {
    try {
      const input: Record<string, unknown> = {};
      for (const inp of spec.inputs) {
        const raw = fields[inp.name];
        if (raw === undefined || raw === "") throw new Error(`Fill in “${inp.name}” first`);
        input[inp.name] = parseInputText(inp.type, raw);
      }
      setSel(-1);
      const tr = run(input, true);
      if (tr) api.current?.toast(`Trace rebuilt — ${tr.steps.length} steps`);
    } catch (e) {
      setErr((e as Error).message);
      api.current?.toast((e as Error).message);
    }
  };

  return (
    <div className="tv-root">
      <div className="topbar">
        <a className="home" href="#/" title="Back to the problem library">
          ← Library
        </a>
        <div className="brand">
          <div className="badge">◈</div>
          <div>
            <b>
              TRACEVISION <span style={{ color: "var(--amb)" }}>v3</span>
            </b>
            <small>FOLLOW THE ARROWS · ZOOM INSIDE · SEE THE DATA</small>
          </div>
        </div>
        <div className="pchip">
          <span className="lc">LC {pr.id}</span>
          {pr.title}
          <span className="df">{pr.difficulty.toUpperCase()}</span>
        </div>
        <div className="dockbar" title="Position of Data square relative to Flow square">
          {(["left", "right", "up", "down"] as const).map((d) => (
            <button key={d} className={`hbtn${dock === d ? " on" : ""}`} onClick={() => setDock(d)}>
              {d === "left" ? "◧" : d === "right" ? "◨" : d === "up" ? "⬒" : "⬓"} {d[0].toUpperCase() + d.slice(1)}
            </button>
          ))}
        </div>
        <button className="hbtn" id="jsonBtn">
          &lt;/&gt; trace.json
        </button>
        <button className="hbtn on" id="voiceBtn">
          🔊 Voice
        </button>
      </div>

      <div id="stages" className={`dock-${dock}`}>
        <div id="stageWrap">
          <div id="stage">
            <div id="three"></div>
            <div id="destPill">INTRO</div>
            <div id="stepPill">INTRO</div>
            <div id="fade"></div>
          </div>
        </div>
        <div id="dataWrap">
          <div id="dataStage">
            <div id="threeData"></div>
            <div id="dataPill">DATA</div>
          </div>
        </div>
      </div>

      <div id="caption">
        <span id="captionText">{ready ? "Press ▶ to start." : "Loading the 3-D stage…"}</span>
      </div>

      <div className="transport">
        <button className="tbtn" id="restartBtn" title="Restart from the intro">
          ⏮
        </button>
        <button className="tbtn" id="prevBtn" title="Previous step (←)">
          ⏪
        </button>
        <button id="playBtn" title="Play / pause (Space)">
          ▶
        </button>
        <button className="tbtn" id="nextBtn" title="Next step (→)">
          ⏩
        </button>
        <div className="timeline" id="timeline"></div>
        <select id="speedSel" title="Speed" defaultValue="1">
          {[0.75, 1, 1.25, 1.5, 2, 3, 4, 5].map((s) => (
            <option key={s} value={s}>
              {s === 1 ? "1.0" : s}×
            </option>
          ))}
        </select>
        <select id="voiceSel" title="Browser voice" defaultValue="">
          <option value="">Voice: auto</option>
        </select>
        <span className="meta" id="timeMeta">
          0 / 0
        </span>
      </div>

      <div className="testbar">
        <label>TEST CASE</label>
        {spec.examples.map((ex, i) => (
          <button key={i} className={"chip" + (sel === i ? " on" : "")} onClick={() => pickExample(i)} title={ex.name || ""}>
            {spec.inputs.map((inp) => `${spec.inputs.length > 1 ? inp.name + "=" : ""}${short(ex.input[inp.name])}`).join(" ")} → {short(ex.expected)}
          </button>
        ))}
        {spec.inputs.map((inp) => (
          <span className="field" key={inp.name}>
            <span>{inp.name}</span>
            <input
              value={fields[inp.name] ?? ""}
              placeholder={placeholders[inp.name]}
              maxLength={inp.type === "string" ? 64 : 400}
              onChange={(e) => setFields((f) => ({ ...f, [inp.name]: e.target.value }))}
              onKeyDown={(e) => e.key === "Enter" && runCustom()}
              title={`${inp.type}${inp.type.endsWith("[]") ? " — e.g. 1,2,3 or [1,2,3]" : ""}`}
            />
          </span>
        ))}
        <button className="pillbtn" onClick={runCustom}>
          Rebuild &amp; Play
        </button>
        <span className="legend">
          code on the <b>left</b> · data on the <b>right</b>
        </span>
        {err && <span className="err">⚠ {err}</span>}
      </div>

      <div className="modal" id="jsonModal">
        <div className="modal-card">
          <div className="modal-head">
            <div style={{ flex: 1 }}>
              <b>🤖 Trace JSON (v4)</b>
              <p>
                The AI only authors the problem spec. This trace is produced from it by the deterministic engine: flow graph, one entry per block visit,
                narration, the 3 evaluation lines and every data-structure view. The runtime only plays it.
              </p>
            </div>
            <button className="gbtn" id="closeModal">
              ✕
            </button>
          </div>
          <div className="modal-body">
            <pre id="jsonPre"></pre>
          </div>
          <div className="modal-foot">
            <button className="gbtn primary" id="copyJson">
              ⧉ Copy JSON
            </button>
            <button className="gbtn" id="downloadJson">
              ⬇ Download trace.json
            </button>
            <button className="gbtn" id="closeModal2">
              Close
            </button>
          </div>
        </div>
      </div>
      <div id="toast"></div>
    </div>
  );
}
