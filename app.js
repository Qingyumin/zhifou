/* 知否 ZhiFou · 公开网页版主应用控制器 */

import {
  escHtml,
  getZhiFouLogoSvg,
  renderMindMapSvg,
  renderRadarChartSvg,
  renderSystemTopologySvg,
  renderSourceDonutSvg,
  renderDimensionCompassSvg,
  formatRichProse,
  buildStandaloneRichHtml
} from "./charts.js";

import {
  BUILTIN_PUBLIC_MODELS,
  loadUserModelConfig,
  saveUserModelConfig,
  probeEnvironment,
  runBrowserCloudResearch,
  runLocalCopilotResearch
} from "./engine.js";

const USER_VAULT_KEY = "zhifou_user_vault_v1";

const state = {
  exemplars: [],
  userReports: [],
  activeReport: null,
  env: {
    localCopilotConnected: false,
    localBridgeUrl: "http://127.0.0.1:3080/wanwu-bida/api",
    copilotDefault: null,
    copilotModels: [],
    ollamaModels: []
  },
  selectedRoute: "qwen-cloud::Qwen/Qwen2.5-7B-Instruct",
  viewTab: "all", // all | mindmap | charts | refs
  mindmapLayout: "tree", // tree | radial
  mindmapZoom: 1,
  mindmapCollapsed: {},
  vaultFilter: "",
  running: false,
  abortCtrl: null,
  liveProgress: null,
  cachedCss: ""
};

function loadSavedUserReports() {
  try {
    const arr = JSON.parse(localStorage.getItem(USER_VAULT_KEY) || "[]");
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function saveUserReport(report) {
  const next = [report, ...state.userReports.filter((r) => r.id !== report.id)].slice(0, 25);
  state.userReports = next;
  try {
    localStorage.setItem(USER_VAULT_KEY, JSON.stringify(next));
  } catch {
    // Quota exceeded fallback
  }
}

function getAllReports() {
  const map = new Map();
  for (const r of state.userReports) map.set(r.id, r);
  for (const r of state.exemplars) {
    if (!map.has(r.id)) map.set(r.id, r);
  }
  return Array.from(map.values());
}

function showToast(msg) {
  const el = document.getElementById("zf-toast");
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => {
    el.hidden = true;
  }, 3200);
}

function downloadBlob(filename, content, mime = "text/html;charset=utf-8") {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function renderModelSelector() {
  const select = document.getElementById("zf-model-select");
  const pill = document.getElementById("zf-conn-pill");
  const pillText = document.getElementById("zf-conn-text");
  if (!select) return;

  const groups = new Map();
  const addItems = (items) => {
    for (const item of items) {
      if (!groups.has(item.group)) groups.set(item.group, []);
      groups.get(item.group).push(item);
    }
  };

  if (state.env.localCopilotConnected && state.env.copilotModels.length) {
    addItems(state.env.copilotModels);
  }
  if (state.env.ollamaModels.length) {
    addItems(state.env.ollamaModels);
  }
  addItems(BUILTIN_PUBLIC_MODELS);

  let html = "";
  for (const [grpName, list] of groups.entries()) {
    html += `<optgroup label="${escHtml(grpName)}">`;
    for (const m of list) {
      const sel = m.id === state.selectedRoute ? " selected" : "";
      html += `<option value="${escHtml(m.id)}"${sel}>${escHtml(m.label)}</option>`;
    }
    html += `</optgroup>`;
  }
  select.innerHTML = html;

  if (pill && pillText) {
    if (state.env.localCopilotConnected) {
      pill.className = "zf-conn-pill is-copilot";
      pillText.textContent = `本机 Copilot 已直连 (${state.env.copilotModels.length} 模型可选)`;
    } else {
      const cfg = loadUserModelConfig();
      pill.className = "zf-conn-pill is-cloud";
      pillText.textContent = cfg.qwenApiKey
        ? "千问 Qwen 直连已就绪"
        : "GitHub 公开免密 / Qwen 引擎已就绪";
    }
  }
}

function renderVaultList() {
  const container = document.getElementById("zf-vault-list");
  const badge = document.getElementById("zf-vault-count");
  if (!container) return;

  const all = getAllReports();
  if (badge) badge.textContent = `${all.length} 卷`;

  const kw = state.vaultFilter.trim().toLowerCase();
  const filtered = kw
    ? all.filter(
        (r) =>
          String(r.title || "").toLowerCase().includes(kw) ||
          String(r.query || "").toLowerCase().includes(kw) ||
          String(r.category || "").toLowerCase().includes(kw)
      )
    : all;

  container.innerHTML = filtered
    .map((r) => {
      const active = state.activeReport?.id === r.id ? " is-active" : "";
      const refCnt = Array.isArray(r.references) ? r.references.length : r.referenceCount || 0;
      return `<button type="button" class="zf-vault-item${active}" data-report-id="${escHtml(r.id)}">
        <div class="zf-vault-item-title">${escHtml(r.query || r.title)}</div>
        <div class="zf-vault-item-meta">
          <span>${escHtml(r.category || "深度研报")}</span>
          <span>${refCnt} 信源</span>
        </div>
      </button>`;
    })
    .join("");
}

function renderRightToc() {
  const compassEl = document.getElementById("zf-compass-box");
  const metaEl = document.getElementById("zf-toc-meta");
  const r = state.activeReport;
  if (!r) return;
  if (compassEl) {
    compassEl.innerHTML = renderDimensionCompassSvg(r);
  }
  if (metaEl) {
    metaEl.innerHTML = `
      <div style="font-size:12px;color:var(--ink-secondary);display:flex;flex-direction:column;gap:5px">
        <div><strong>一、点：</strong>${(r.point?.items || []).length} 项第一性原理</div>
        <div><strong>二、线：</strong>${(r.line?.timeline || []).length} 节点 · ${(r.line?.threads || []).length} 因果链</div>
        <div><strong>三、面：</strong>${(r.plane?.facets || []).length} 板块 · 雷达对标</div>
        <div><strong>四、体：</strong>${(r.cube?.systemLoops || []).length} 飞轮 · ${(r.cube?.actionBlueprint || []).length} 阶段方案</div>
        <div><strong>五、考据：</strong>${(r.references || []).length} 条可点击信源</div>
      </div>
    `;
  }
}

function renderLiveProgressBanner() {
  const box = document.getElementById("zf-live-box");
  if (!box) return;
  if (!state.running || !state.liveProgress) {
    box.hidden = true;
    box.innerHTML = "";
    return;
  }
  box.hidden = false;
  const qs = state.liveProgress.quadStatus || {};
  const quadItem = (key, name) => {
    const st = qs[key] || "pending";
    const cls = st === "done" ? " is-done" : st === "streaming" ? " is-streaming" : "";
    const txt = st === "done" ? "已完成" : st === "streaming" ? "推演中" : "待命";
    return `<div class="zf-quad-pill${cls}"><span>${name}</span><span>${txt}</span></div>`;
  };

  box.innerHTML = `
    <div class="zf-live-top">
      <div class="zf-live-status">
        <span class="zf-pulse-dot"></span>
        <span>${escHtml(state.liveProgress.message || "正在执行多源考据与四维并发推演…")}</span>
      </div>
      <button type="button" class="zf-mini-btn" id="zf-cancel-btn">中止任务</button>
    </div>
    <div class="zf-quad-pills">
      ${quadItem("point", "一、点 · 原点公理")}
      ${quadItem("line", "二、线 · 演化因果")}
      ${quadItem("plane", "三、面 · 全景对标")}
      ${quadItem("cube", "四、体 · 系统方案")}
    </div>
  `;
  document.getElementById("zf-cancel-btn")?.addEventListener("click", () => {
    state.abortCtrl?.abort();
  });
}

function buildMindMapFrameHtml(r) {
  const svg = renderMindMapSvg(r, {
    layout: state.mindmapLayout,
    collapsed: state.mindmapCollapsed,
    zoom: state.mindmapZoom
  });
  return `
    <div class="zf-diagram-frame" id="sec-mindmap">
      <div class="zf-diagram-toolbar">
        <div>
          <div class="zf-diagram-title">全息四维交互式思维导图 · Interactive Mind Map</div>
          <div style="font-size:11.5px;color:var(--ink-muted)">点击彩色主干胶囊可折叠/展开分支 · 点击任意子节点平滑定位至正文深度论证</div>
        </div>
        <div class="zf-diagram-actions">
          <button type="button" class="zf-mini-btn${state.mindmapLayout === "tree" ? " is-active" : ""}" data-mm-layout="tree">结构逻辑树</button>
          <button type="button" class="zf-mini-btn${state.mindmapLayout === "radial" ? " is-active" : ""}" data-mm-layout="radial">中心放射图</button>
          <button type="button" class="zf-mini-btn" data-mm-zoom="0.88">缩小</button>
          <button type="button" class="zf-mini-btn" data-mm-zoom="1">100%</button>
          <button type="button" class="zf-mini-btn" data-mm-zoom="1.18">放大</button>
          <button type="button" class="zf-mini-btn" id="zf-dl-mindmap-btn">导出 SVG 脑图</button>
        </div>
      </div>
      <div class="zf-mindmap-viewport">${svg}</div>
    </div>
  `;
}

function renderReportCanvas() {
  const container = document.getElementById("zf-report-canvas");
  if (!container) return;

  const r = state.liveProgress?.partialReport || state.activeReport;
  if (!r) {
    container.innerHTML = `<div class="zf-dossier" style="padding:48px;text-align:center;color:var(--ink-muted)">请在上方输入任意词语、历史人物、学术命题或行业名称开启四维考据。</div>`;
    return;
  }

  const refs = r.references || [];
  const mindMapBlock = buildMindMapFrameHtml(r);
  const radarSvg = renderRadarChartSvg(r.plane?.spectrumChart?.bars || []);
  const topoSvg = renderSystemTopologySvg(r);
  const { donutSvg, legendHtml } = renderSourceDonutSvg(refs);

  // Hero block (shown in 'all')
  const heroHtml = `
    <section class="zf-hero" id="sec-overview">
      <div class="zf-hero-meta">
        <span class="zf-tag brand">${escHtml(r.category || "四维深度考据")}</span>
        ${r.englishTerm ? `<span class="zf-tag">${escHtml(r.englishTerm)}</span>` : ""}
        <span class="zf-tag">${refs.length} 条可核验实证文献</span>
        ${r.elapsedMs ? `<span class="zf-tag">${(r.elapsedMs / 1000).toFixed(1)}s 生成</span>` : ""}
        ${r.modelUsed ? `<span class="zf-tag">引擎：${escHtml(r.modelUsed)}</span>` : ""}
      </div>
      <h1 class="zf-hero-title">${escHtml(r.title)}</h1>
      ${r.subtitle ? `<p class="zf-hero-sub">${escHtml(r.subtitle)}</p>` : ""}
      ${
        r.oneLineEssence
          ? `<div class="zf-essence-callout">
              <div class="zf-essence-label">本质奇点 · One-Line Essence</div>
              <div class="zf-essence-text">${escHtml(r.oneLineEssence)}</div>
            </div>`
          : ""
      }
      ${r.abstract ? `<p class="zf-abstract">${formatRichProse(r.abstract)}</p>` : ""}
      ${
        (r.hardFacts || []).length
          ? `<div class="zf-facts-box">
              <div class="zf-facts-head">权威百科实证硬事实档案（零推理篡改）</div>
              <div class="zf-facts-chips">${r.hardFacts
                .slice(0, 12)
                .map((f) => `<span class="zf-fact-chip">${escHtml(f)}</span>`)
                .join("")}</div>
            </div>`
          : ""
      }
      ${
        (r.visualAssets || []).length
          ? `<div class="zf-visual-gallery">${r.visualAssets
              .map(
                (v) => `<a class="zf-visual-card" href="${escHtml(v.sourceUrl || v.imageUrl)}" target="_blank" rel="noopener noreferrer">
                  <img src="${escHtml(v.imageUrl)}" alt="${escHtml(v.title)}" referrerpolicy="no-referrer" loading="lazy"/>
                  <div>
                    <div style="font-weight:700;font-size:13.5px;color:var(--ink-strong)">${escHtml(v.title)}</div>
                    <div style="font-size:12px;color:var(--ink-muted)">${escHtml(v.attribution || "百科实证图集")} ↗</div>
                  </div>
                </a>`
              )
              .join("")}</div>`
          : ""
      }
      ${
        (r.keyMetrics || []).length
          ? `<div class="zf-metrics-strip">${r.keyMetrics
              .map(
                (m) => `<div class="zf-metric-box">
                  <div class="zf-metric-lbl">${escHtml(m.label)}</div>
                  <div class="zf-metric-val">${escHtml(m.value)}</div>
                  <div class="zf-metric-note">${formatRichProse(m.note, m.sourceIds)}</div>
                </div>`
              )
              .join("")}</div>`
          : ""
      }
    </section>
  `;

  // Section 1: Point
  const pointSec = `
    <section class="zf-section" id="sec-point">
      <div class="zf-sec-header">
        <div>
          <span class="zf-sec-kicker p">一、点 · POINT · 原点与第一性原理</span>
          <h2 class="zf-sec-title">原子定义、核心公理与定量锚点</h2>
        </div>
      </div>
      ${r.point?.thesis ? `<div class="zf-thesis-banner">${formatRichProse(r.point.thesis)}</div>` : ""}
      <div class="zf-cards-2col">
        ${(r.point?.items || [])
          .map(
            (p) => `<article class="zf-analytic-card">
              <div class="zf-card-head">
                <span class="zf-card-id p">${escHtml(p.id)} · ${escHtml(p.tag)}</span>
                <span class="zf-tag">${escHtml(p.epistemicType || "本质界定")}</span>
              </div>
              <h3 class="zf-card-title">${escHtml(p.title)}</h3>
              <p class="zf-card-lead">${escHtml(p.summary)}</p>
              <p class="zf-card-prose">${formatRichProse(p.deepDive, p.citations)}</p>
              ${p.anchorFormulaOrFact ? `<div class="zf-anchor-note">${escHtml(p.anchorFormulaOrFact)}</div>` : ""}
            </article>`
          )
          .join("")}
      </div>
    </section>
  `;

  // Section 2: Line
  const lineSec = `
    <section class="zf-section" id="sec-line">
      <div class="zf-sec-header">
        <div>
          <span class="zf-sec-kicker l">二、线 · LINE · 历史演进与因果传导</span>
          <h2 class="zf-sec-title">关键里程碑时间轴与多维因果链</h2>
        </div>
      </div>
      ${r.line?.thesis ? `<div class="zf-thesis-banner">${formatRichProse(r.line.thesis)}</div>` : ""}
      ${
        (r.line?.timeline || []).length
          ? `<div class="zf-timeline">${r.line.timeline
              .map(
                (t) => `<div class="zf-tl-node">
                  <div class="zf-tl-era">${escHtml(t.eraOrYear)}</div>
                  <div class="zf-tl-title">${escHtml(t.title)}</div>
                  <p class="zf-card-prose">${escHtml(t.detail)}</p>
                  <div style="font-size:12.5px;color:var(--ink-secondary);margin-top:5px"><strong>拐点意义：</strong>${formatRichProse(t.significance, t.citations)}</div>
                </div>`
              )
              .join("")}</div>`
          : ""
      }
      <div class="zf-cards-2col">
        ${(r.line?.threads || [])
          .map(
            (th) => `<article class="zf-analytic-card">
              <div class="zf-card-head"><span class="zf-card-id l">${escHtml(th.id)} · ${escHtml(th.lineType)}</span></div>
              <h3 class="zf-card-title">${escHtml(th.title)}</h3>
              ${
                (th.causalChain || []).length
                  ? `<div class="zf-flow-steps">${th.causalChain
                      .map((c) => `<span class="zf-flow-pill">${escHtml(c)}</span>`)
                      .join('<span class="zf-flow-arrow">→</span>')}</div>`
                  : ""
              }
              <p class="zf-card-prose">${formatRichProse(th.deepDive, th.citations)}</p>
            </article>`
          )
          .join("")}
      </div>
    </section>
  `;

  // Section 3: Plane + Matrix + Radar
  const tbl = r.plane?.comparisonTable;
  const compTableHtml =
    tbl?.columns?.length && tbl?.rows?.length
      ? `<div class="zf-table-wrap">
          <table class="zf-table">
            <thead><tr>${tbl.columns.map((c) => `<th>${escHtml(c)}</th>`).join("")}</tr></thead>
            <tbody>${tbl.rows
              .map(
                (row) =>
                  `<tr>${(Array.isArray(row) ? row : []).map((cell) => `<td>${escHtml(cell)}</td>`).join("")}</tr>`
              )
              .join("")}</tbody>
          </table>
        </div>`
      : "";

  const bars = r.plane?.spectrumChart?.bars || [];
  const radarAndBarsHtml = bars.length
    ? `<div class="zf-diagram-frame">
        <div class="zf-diagram-toolbar">
          <span class="zf-diagram-title">${escHtml(r.plane?.spectrumChart?.title || "多维量化谱系与五维结构雷达图")}</span>
          <span style="font-size:12px;color:var(--ink-muted)">雷达多边形 + 基准条形双视图</span>
        </div>
        <div class="zf-radar-grid">
          <div>${radarSvg}</div>
          <div class="zf-bar-list">
            ${bars
              .map((b) => {
                const v = Math.min(100, Math.max(5, Number(b.value) || 68));
                return `<div>
                  <div style="display:flex;justify-content:space-between;font-size:13px">
                    <strong style="color:var(--ink-strong)">${escHtml(b.label)}</strong>
                    <span style="color:var(--ink-muted)">${v} / 100 · ${escHtml(b.benchmark || "")}</span>
                  </div>
                  <div class="zf-bar-track"><div class="zf-bar-fill" style="transform:scaleX(${(v / 100).toFixed(2)})"></div></div>
                  <div style="font-size:12px;color:var(--ink-secondary)">${escHtml(b.note || "")}</div>
                </div>`;
              })
              .join("")}
          </div>
        </div>
      </div>`
    : "";

  const planeSec = `
    <section class="zf-section" id="sec-plane">
      <div class="zf-sec-header">
        <div>
          <span class="zf-sec-kicker m">三、面 · PLANE · 全景格局与横向对标</span>
          <h2 class="zf-sec-title">核心流派/版图切面、对比矩阵与能力雷达</h2>
        </div>
      </div>
      ${r.plane?.thesis ? `<div class="zf-thesis-banner">${formatRichProse(r.plane.thesis)}</div>` : ""}
      <div class="zf-cards-2col">
        ${(r.plane?.facets || [])
          .map(
            (f) => `<article class="zf-analytic-card">
              <div class="zf-card-head">
                <span class="zf-card-id m">${escHtml(f.id)} · ${escHtml(f.shareOrWeight)}</span>
                <span class="zf-tag">${escHtml(f.role)}</span>
              </div>
              <h3 class="zf-card-title">${escHtml(f.title)}</h3>
              <p class="zf-card-prose">${formatRichProse(f.deepDive, f.citations)}</p>
              <div class="zf-split-box">
                <div><strong style="color:var(--state-ok)">优势条件：</strong>${escHtml(f.pros)}</div>
                <div><strong style="color:var(--state-warn)">局限边界：</strong>${escHtml(f.cons)}</div>
              </div>
            </article>`
          )
          .join("")}
      </div>
      ${compTableHtml}
      ${radarAndBarsHtml}
    </section>
  `;

  // Section 4: Cube + Topology + Action Blueprint
  const topoBlock = topoSvg
    ? `<div class="zf-diagram-frame">
        <div class="zf-diagram-toolbar">
          <span class="zf-diagram-title">立体耦合知识网络拓扑图 · System Coupling Network</span>
          <span style="font-size:12px;color:var(--ink-muted)">展示「点·线·面·体」关键要素之间的结构耦合关系</span>
        </div>
        ${topoSvg}
      </div>`
    : "";

  const cubeSec = `
    <section class="zf-section" id="sec-cube">
      <div class="zf-sec-header">
        <div>
          <span class="zf-sec-kicker s">四、体 · CUBE · 系统涌现与行动方案</span>
          <h2 class="zf-sec-title">立体生态拓扑、正负反馈飞轮与三阶段实践蓝图</h2>
        </div>
      </div>
      ${r.cube?.thesis ? `<div class="zf-thesis-banner">${formatRichProse(r.cube.thesis)}</div>` : ""}
      ${topoBlock}
      <div class="zf-cards-2col">
        ${(r.cube?.systemLoops || [])
          .map(
            (s) => `<article class="zf-analytic-card">
              <div class="zf-card-head"><span class="zf-card-id s">${escHtml(s.id)} · ${escHtml(s.loopType)}</span></div>
              <h3 class="zf-card-title">${escHtml(s.title)}</h3>
              ${
                (s.cycleNodes || []).length
                  ? `<div class="zf-flow-steps">${s.cycleNodes
                      .map((n) => `<span class="zf-flow-pill">${escHtml(n)}</span>`)
                      .join('<span class="zf-flow-arrow">↻</span>')}</div>`
                  : ""
              }
              <p class="zf-card-prose">${formatRichProse(s.deepDive, s.citations)}</p>
            </article>`
          )
          .join("")}
      </div>
      ${
        (r.cube?.actionBlueprint || []).length
          ? `<div class="zf-roadmap-grid">${r.cube.actionBlueprint
              .map(
                (b) => `<div class="zf-phase-card">
                  <span class="zf-tag brand" style="align-self:flex-start">${escHtml(b.phase)}</span>
                  <h3 class="zf-card-title">${escHtml(b.title)}</h3>
                  <div style="font-size:13px;color:var(--ink-secondary)"><strong>阶段目标：</strong>${escHtml(b.objective)}</div>
                  <ul style="margin:4px 0;padding-left:18px;font-size:13.5px;color:var(--ink-body)">${(b.actions || [])
                    .map((a) => `<li>${escHtml(a)}</li>`)
                    .join("")}</ul>
                  <div class="zf-anchor-note">交付标尺：${escHtml(b.deliverableOrMetric)}</div>
                </div>`
              )
              .join("")}</div>`
          : ""
      }
    </section>
  `;

  // Section 5: References + Donut Ring
  const refsSec = `
    <section class="zf-section" id="sec-refs">
      <div class="zf-sec-header">
        <div>
          <span class="zf-sec-kicker p">五、考据 · VERIFIED BIBLIOGRAPHY</span>
          <h2 class="zf-sec-title">可核验中英实证信源与文献构成 (${refs.length})</h2>
        </div>
      </div>
      <div class="zf-diagram-frame">
        <div class="zf-refs-summary-grid">
          <div>${donutSvg}</div>
          <div>${legendHtml}</div>
        </div>
      </div>
      <div class="zf-ref-list">
        ${refs
          .map(
            (ref) => `<div class="zf-ref-item" id="ref-${escHtml(ref.id)}">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
                <div style="font-weight:700;color:var(--ink-strong)">
                  <span style="font-family:var(--font-mono);color:var(--brand-primary);margin-right:6px">[${escHtml(ref.id)}]</span>
                  <a href="${escHtml(ref.url)}" target="_blank" rel="noopener noreferrer">${escHtml(ref.title)} ↗</a>
                </div>
                <span class="zf-tag">${escHtml(ref.verificationBadge || ref.kind)}</span>
              </div>
              <div style="font-size:12px;color:var(--ink-muted);margin:4px 0">
                ${escHtml(ref.authors || "")} (${escHtml(ref.year || "")}) · ${escHtml(ref.venue || "")}${ref.doi ? ` · DOI: ${escHtml(ref.doi)}` : ""}
              </div>
              <div style="font-size:13px;color:var(--ink-secondary)">${escHtml(ref.snippet || "")}</div>
            </div>`
          )
          .join("")}
      </div>
    </section>
  `;

  if (state.viewTab === "mindmap") {
    container.innerHTML = `<article class="zf-dossier"><section class="zf-section">${mindMapBlock}</section></article>`;
  } else if (state.viewTab === "charts") {
    container.innerHTML = `<article class="zf-dossier">
      <section class="zf-section">
        <h2 class="zf-sec-title" style="margin-bottom:16px">${escHtml(r.title)} · 全景图形与量化图表总览</h2>
        ${mindMapBlock}
        ${radarAndBarsHtml}
        ${compTableHtml}
        ${topoBlock}
        <div class="zf-diagram-frame"><div class="zf-diagram-toolbar"><span class="zf-diagram-title">实证文献信源构成环图</span></div><div class="zf-refs-summary-grid"><div>${donutSvg}</div><div>${legendHtml}</div></div></div>
      </section>
    </article>`;
  } else if (state.viewTab === "refs") {
    container.innerHTML = `<article class="zf-dossier">${refsSec}</article>`;
  } else {
    container.innerHTML = `<article class="zf-dossier">
      ${heroHtml}
      <section class="zf-section">${mindMapBlock}</section>
      ${pointSec}
      ${lineSec}
      ${planeSec}
      ${cubeSec}
      ${refsSec}
    </article>`;
  }

  bindCanvasInteractions(r);
  renderRightToc();
}

function bindCanvasInteractions(report) {
  const container = document.getElementById("zf-report-canvas");
  if (!container) return;

  // Mindmap layout switch
  container.querySelectorAll("[data-mm-layout]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.mindmapLayout = btn.getAttribute("data-mm-layout");
      renderReportCanvas();
    });
  });

  // Mindmap zoom
  container.querySelectorAll("[data-mm-zoom]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.mindmapZoom = Number(btn.getAttribute("data-mm-zoom")) || 1;
      renderReportCanvas();
    });
  });

  // Mindmap branch expand/collapse
  container.querySelectorAll(".zf-mm-toggle").forEach((g) => {
    g.addEventListener("click", () => {
      const br = g.getAttribute("data-branch");
      if (!br) return;
      state.mindmapCollapsed[br] = !state.mindmapCollapsed[br];
      renderReportCanvas();
    });
  });

  // Mindmap leaf jump
  container.querySelectorAll(".zf-mm-leaf").forEach((g) => {
    g.addEventListener("click", () => {
      const targetId = g.getAttribute("data-jump");
      if (state.viewTab !== "all") {
        state.viewTab = "all";
        updateViewTabButtons();
        renderReportCanvas();
      }
      setTimeout(() => {
        document.getElementById(targetId)?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 40);
    });
  });

  // Download SVG mindmap
  document.getElementById("zf-dl-mindmap-btn")?.addEventListener("click", () => {
    const svg = renderMindMapSvg(report, {
      layout: state.mindmapLayout,
      collapsed: {},
      zoom: 1
    }).replace(/var\(--bg-surface\)/g, "#ffffff")
      .replace(/var\(--ink-strong\)/g, "#0f172a")
      .replace(/var\(--ink-muted\)/g, "#64748b")
      .replace(/var\(--border-subtle\)/g, "#e2e8f0");
    const safeName = String(report.query || report.title || "zhifou").replace(/[\\/:*?"<>|]/g, "_");
    downloadBlob(`知否思维导图_${safeName}.svg`, svg, "image/svg+xml;charset=utf-8");
    showToast("已导出高清矢量思维导图 (.svg)");
  });

  // Inline [R#] citation click -> scroll & highlight
  container.querySelectorAll(".zf-cite-btn[data-ref]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const refId = btn.getAttribute("data-ref");
      const el = document.getElementById(`ref-${refId}`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        el.classList.add("is-highlighted");
        setTimeout(() => el.classList.remove("is-highlighted"), 2400);
      }
    });
  });
}

function updateViewTabButtons() {
  document.querySelectorAll("[data-view-tab]").forEach((btn) => {
    btn.classList.toggle("is-active", btn.getAttribute("data-view-tab") === state.viewTab);
  });
}

async function handleStartResearch(e) {
  e?.preventDefault?.();
  if (state.running) return;

  const inputEl = document.getElementById("zf-query-input");
  const modeEl = document.getElementById("zf-mode-select");
  const depthEl = document.getElementById("zf-depth-select");
  const focusEl = document.getElementById("zf-focus-input");

  const query = String(inputEl?.value || "").trim();
  if (!query) {
    inputEl?.focus();
    showToast("请输入要探究的词语、人物、观点或行业");
    return;
  }

  state.running = true;
  state.abortCtrl = new AbortController();
  state.mindmapCollapsed = {};
  state.liveProgress = {
    phase: "initializing",
    message: `正在启动「${query}」多源实证检索与四维推演…`,
    quadStatus: { point: "pending", line: "pending", plane: "pending", cube: "pending" }
  };

  const submitBtn = document.getElementById("zf-submit-btn");
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = "正在推演…";
  }
  renderLiveProgressBanner();

  try {
    const params = {
      query,
      mode: modeEl?.value || "encyclopedia",
      depth: depthEl?.value || "standard",
      focusAngle: String(focusEl?.value || "").trim(),
      routeId: state.selectedRoute
    };

    let report;
    if (state.selectedRoute.startsWith("copilot-bridge::") && state.env.localCopilotConnected) {
      report = await runLocalCopilotResearch(
        state.env.localBridgeUrl,
        params,
        (prog) => {
          state.liveProgress = { ...state.liveProgress, ...prog };
          renderLiveProgressBanner();
          if (prog.partialReport) renderReportCanvas();
        },
        state.abortCtrl.signal
      );
    } else {
      report = await runBrowserCloudResearch(
        params,
        (prog) => {
          state.liveProgress = { ...state.liveProgress, ...prog };
          renderLiveProgressBanner();
        },
        state.abortCtrl.signal
      );
    }

    saveUserReport(report);
    state.activeReport = report;
    state.liveProgress = null;
    renderVaultList();
    renderReportCanvas();
    showToast(`《${query}》四维全息研报编纂完成`);
  } catch (err) {
    showToast(err?.message || "推演过程中出现异常");
  } finally {
    state.running = false;
    state.liveProgress = null;
    renderLiveProgressBanner();
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = "知否推演";
    }
  }
}

async function initApp() {
  // Inject extracted vector 「知」 logo into brand slot
  const logoSlot = document.getElementById("zf-brand-logo");
  if (logoSlot) logoSlot.innerHTML = getZhiFouLogoSvg(34);

  // Cache styles.css for standalone HTML export
  try {
    const cssResp = await fetch("./styles.css");
    if (cssResp.ok) state.cachedCss = await cssResp.text();
  } catch {
    state.cachedCss = "";
  }

  // Load saved user reports + pre-seeded exemplars
  state.userReports = loadSavedUserReports();
  try {
    const exResp = await fetch("./data/exemplars.json");
    if (exResp.ok) {
      const exJson = await exResp.json();
      state.exemplars = Array.isArray(exJson?.reports) ? exJson.reports : [];
    }
  } catch {
    state.exemplars = [];
  }

  // Probe local Copilot bridge (127.0.0.1:3080) & local Ollama Qwen
  const env = await probeEnvironment();
  state.env = env;

  const userCfg = loadUserModelConfig();
  if (env.localCopilotConnected && env.copilotDefault) {
    const defaultId = `copilot-bridge::${env.copilotDefault.provider}::${env.copilotDefault.model}`;
    state.selectedRoute = defaultId;
  } else if (userCfg.preferredRoute) {
    state.selectedRoute = userCfg.preferredRoute;
  } else {
    state.selectedRoute = "qwen-cloud::Qwen/Qwen2.5-7B-Instruct";
  }

  // Pick initial active report & optional URL params (?tab=charts&q=...)
  const urlParams = new URLSearchParams(window.location.search);
  const tabParam = urlParams.get("tab");
  if (tabParam && ["all", "mindmap", "charts", "refs"].includes(tabParam)) {
    state.viewTab = tabParam;
  }
  const all = getAllReports();
  const qParam = urlParams.get("q");
  const matchedByQ = qParam ? all.find((r) => r.query === qParam || String(r.title || "").includes(qParam)) : null;
  state.activeReport = matchedByQ || env.localInitialReport || all[0] || null;

  updateViewTabButtons();
  renderModelSelector();
  renderVaultList();
  renderReportCanvas();

  // Event listeners
  document.getElementById("zf-search-form")?.addEventListener("submit", handleStartResearch);

  document.getElementById("zf-model-select")?.addEventListener("change", (e) => {
    state.selectedRoute = e.target.value;
    saveUserModelConfig({ preferredRoute: state.selectedRoute });
    showToast(`已切换推演模型：${e.target.options[e.target.selectedIndex]?.text || state.selectedRoute}`);
  });

  document.querySelectorAll("[data-quick-topic]").forEach((chip) => {
    chip.addEventListener("click", () => {
      const q = chip.getAttribute("data-quick-topic");
      const m = chip.getAttribute("data-quick-mode") || "encyclopedia";
      const inputEl = document.getElementById("zf-query-input");
      const modeEl = document.getElementById("zf-mode-select");
      if (inputEl) inputEl.value = q;
      if (modeEl) modeEl.value = m;
      // If already in vault, display immediately while allowing re-run
      const existing = getAllReports().find((r) => r.query === q);
      if (existing) {
        state.activeReport = existing;
        renderVaultList();
        renderReportCanvas();
        showToast(`已打开典藏长卷《${q}》，点击“知否推演”可用当前模型重新生成`);
      } else {
        handleStartResearch();
      }
    });
  });

  document.getElementById("zf-vault-list")?.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-report-id]");
    if (!btn) return;
    const id = btn.getAttribute("data-report-id");
    const found = getAllReports().find((r) => r.id === id);
    if (found) {
      state.activeReport = found;
      state.mindmapCollapsed = {};
      renderVaultList();
      renderReportCanvas();
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  });

  document.getElementById("zf-vault-search")?.addEventListener("input", (e) => {
    state.vaultFilter = e.target.value || "";
    renderVaultList();
  });

  document.querySelectorAll("[data-view-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.viewTab = btn.getAttribute("data-view-tab") || "all";
      updateViewTabButtons();
      renderReportCanvas();
    });
  });

  document.querySelectorAll("[data-toc-jump]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.getAttribute("data-toc-jump");
      if (state.viewTab !== "all") {
        state.viewTab = "all";
        updateViewTabButtons();
        renderReportCanvas();
      }
      setTimeout(() => {
        document.getElementById(target)?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 30);
    });
  });

  // Export rich HTML
  document.getElementById("zf-export-html-btn")?.addEventListener("click", () => {
    if (!state.activeReport) return;
    const html = buildStandaloneRichHtml(state.activeReport, state.cachedCss);
    const safe = String(state.activeReport.query || state.activeReport.title || "report").replace(/[\\/:*?"<>|]/g, "_");
    downloadBlob(`知否_${safe}_全息图文研报.html`, html, "text/html;charset=utf-8");
    showToast("已导出含思维导图与雷达图的独立 HTML 研报");
  });

  // Print
  document.getElementById("zf-print-btn")?.addEventListener("click", () => {
    window.print();
  });

  // Theme toggle
  document.getElementById("zf-theme-btn")?.addEventListener("click", () => {
    const root = document.documentElement;
    const next = root.dataset.theme === "dark" ? "light" : "dark";
    root.dataset.theme = next;
    localStorage.setItem("zhifou_theme", next);
  });

  // Settings Modal (for optional Qwen / GitHub Models keys & local Copilot re-probe)
  const modal = document.getElementById("zf-settings-modal");
  document.getElementById("zf-settings-btn")?.addEventListener("click", () => {
    const cfg = loadUserModelConfig();
    document.getElementById("cfg-qwen-key").value = cfg.qwenApiKey || "";
    document.getElementById("cfg-gh-token").value = cfg.githubToken || "";
    document.getElementById("cfg-dash-key").value = cfg.dashscopeKey || "";
    document.getElementById("cfg-local-url").value = cfg.localBridgeUrl || "http://127.0.0.1:3080/wanwu-bida/api";
    if (modal) modal.hidden = false;
  });

  document.getElementById("zf-modal-close")?.addEventListener("click", () => {
    if (modal) modal.hidden = true;
  });

  document.getElementById("zf-settings-save")?.addEventListener("click", async () => {
    saveUserModelConfig({
      qwenApiKey: document.getElementById("cfg-qwen-key").value.trim(),
      githubToken: document.getElementById("cfg-gh-token").value.trim(),
      dashscopeKey: document.getElementById("cfg-dash-key").value.trim(),
      localBridgeUrl: document.getElementById("cfg-local-url").value.trim() || "http://127.0.0.1:3080/wanwu-bida/api"
    });
    if (modal) modal.hidden = true;
    state.env = await probeEnvironment();
    renderModelSelector();
    showToast("引擎配置已保存至浏览器本地并完成重连检测");
  });
}

const savedTheme = localStorage.getItem("zhifou_theme");
if (savedTheme === "dark") {
  document.documentElement.dataset.theme = "dark";
}

initApp();
