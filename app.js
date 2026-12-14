/* 知否 ZhiFou · 商业精简版前端控制器 */

import {
  getZhiFouLogoSvg,
  renderMindMapSvg,
  renderRadarChartSvg,
  renderSystemTopologySvg,
  renderSourceDonutSvg,
  formatRichProse,
  buildStandaloneRichHtml
} from "./charts.js?v=20261214b";

import {
  buildAvailableModelList,
  loadUserModelConfig,
  saveUserModelConfig,
  probeEnvironment,
  runBrowserCloudResearch,
  runLocalCopilotResearch,
  fetchLocalVaultReport
} from "./engine.js?v=20261214b";

const LOCAL_VAULT_KEY = "zhifou_user_vault_v1";

const state = {
  theme: localStorage.getItem("zhifou_theme") || "light",
  env: null,
  exemplars: [],
  userVault: [],
  activeReport: null,
  vaultFilter: "",
  viewTab: "all",
  mindMapMode: "tree",
  mindMapCollapsed: new Set(),
  selectedRouteId: "",
  isRunning: false,
  abortCtrl: null
};

function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function showToast(msg) {
  const el = document.getElementById("zf-toast");
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => {
    el.hidden = true;
  }, 3200);
}

function loadUserVault() {
  try {
    const arr = JSON.parse(localStorage.getItem(LOCAL_VAULT_KEY) || "[]");
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function saveReportToUserVault(report) {
  const existing = loadUserVault().filter((r) => r.id !== report.id && r.query !== report.query);
  const next = [report, ...existing].slice(0, 24);
  localStorage.setItem(LOCAL_VAULT_KEY, JSON.stringify(next));
  state.userVault = next;
}

function applyTheme(theme) {
  state.theme = theme === "dark" ? "dark" : "light";
  document.documentElement.setAttribute("data-theme", state.theme);
  localStorage.setItem("zhifou_theme", state.theme);
}

function renderCitationBadges(ids) {
  if (!Array.isArray(ids) || !ids.length) return "";
  return ids
    .slice(0, 4)
    .map((id) => `<button type="button" class="zf-cite-chip" data-cite-jump="${esc(id)}">[${esc(id)}]</button>`)
    .join("");
}

const hydratedCache = new Map();

function getAllReports() {
  const list = [];
  const seenQueries = new Set();
  const pushUnique = (r) => {
    if (!r || !(r.id || r.query)) return;
    const normQ = String(r.query || r.title || "").trim();
    if (normQ && seenQueries.has(normQ)) return;
    if (normQ) seenQueries.add(normQ);
    list.push(hydratedCache.get(r.id) || r);
  };

  for (const r of state.userVault) pushUnique(r);
  if (state.env?.localInitialReport) pushUnique(state.env.localInitialReport);
  for (const s of state.env?.localVaultSummaries || []) pushUnique(s);
  for (const r of state.exemplars) pushUnique(r);
  return list;
}

async function ensureFullReport(item) {
  if (!item) return null;
  if (item.point && Array.isArray(item.point.items)) return item;
  if (hydratedCache.has(item.id)) return hydratedCache.get(item.id);
  if (state.env?.localCopilotConnected && item.id) {
    const full = await fetchLocalVaultReport(state.env.localBridgeUrl, item.id);
    if (full) {
      hydratedCache.set(full.id, full);
      return full;
    }
  }
  return item;
}

function renderModelSelector() {
  const sel = document.getElementById("zf-model-select");
  const connWrap = document.getElementById("zf-conn-pill");
  if (!sel || !state.env) return;

  const env = state.env;
  const cfg = loadUserModelConfig();
  const options = buildAvailableModelList(env);

  if (env.localCopilotConnected) {
    connWrap.className = "zf-model-picker-wrap is-local";
    connWrap.title = "已连接本机 Copilot";
  } else {
    connWrap.className = "zf-model-picker-wrap is-cloud";
    connWrap.title = "云端免费模型通道";
  }

  const groups = new Map();
  for (const opt of options) {
    if (!groups.has(opt.group)) groups.set(opt.group, []);
    groups.get(opt.group).push(opt);
  }

  sel.innerHTML = [...groups.entries()]
    .map(
      ([gName, items]) =>
        `<optgroup label="${esc(gName)}">${items
          .map((it) => `<option value="${esc(it.id)}">${esc(it.label)}</option>`)
          .join("")}</optgroup>`
    )
    .join("");

  let defaultId = cfg.preferredRouteV2 || "";
  if (!options.some((o) => o.id === defaultId)) {
    if (env.localCopilotConnected && env.copilotDefault) {
      defaultId = `copilot-bridge::${env.copilotDefault.provider}::${env.copilotDefault.model}`;
    } else {
      defaultId = "qwen-cloud::Qwen/Qwen2.5-7B-Instruct";
    }
  }
  if (options.some((o) => o.id === defaultId)) {
    sel.value = defaultId;
  } else if (options[0]) {
    sel.value = options[0].id;
  }
  state.selectedRouteId = sel.value;
}

function renderVaultSidebar() {
  const listEl = document.getElementById("zf-vault-list");
  const filterEl = document.getElementById("zf-vault-search");
  if (!listEl) return;

  const all = getAllReports();
  if (filterEl) filterEl.hidden = all.length <= 6;

  const q = state.vaultFilter.trim().toLowerCase();
  const filtered = q
    ? all.filter((r) => `${r.query || ""} ${r.title || ""}`.toLowerCase().includes(q))
    : all;

  listEl.innerHTML = filtered
    .map((r) => {
      const isActive = state.activeReport && (state.activeReport.id === r.id || state.activeReport.query === r.query);
      const shortTitle = String(r.query || r.title || "").replace(/\s*[（(].*$/, "").trim();
      return `<button type="button" class="zf-vault-item ${isActive ? "is-active" : ""}" data-report-id="${esc(r.id)}">
        <span class="zf-vault-item-title">${esc(shortTitle || r.query || r.title)}</span>
      </button>`;
    })
    .join("");
}

function getCollapsedMap() {
  const obj = {};
  for (const k of state.mindMapCollapsed) obj[k] = true;
  return obj;
}

function renderMindMapBlock(report) {
  const svgStr = renderMindMapSvg(report, {
    layout: state.mindMapMode,
    collapsed: getCollapsedMap()
  });

  return `<section class="zf-mindmap-card" id="sec-mindmap">
    <div class="zf-mindmap-toolbar">
      <span class="zf-card-kicker">思维导图</span>
      <div class="zf-mm-controls">
        <div class="zf-seg-group">
          <button type="button" class="zf-seg-btn ${state.mindMapMode === "tree" ? "is-active" : ""}" data-mm-mode="tree">树图</button>
          <button type="button" class="zf-seg-btn ${state.mindMapMode === "radial" ? "is-active" : ""}" data-mm-mode="radial">放射</button>
        </div>
        <button type="button" class="zf-mini-btn" id="btn-download-mm-svg" title="导出 SVG 导图">SVG</button>
      </div>
    </div>
    <div class="zf-mindmap-stage">
      <div id="zf-mm-svg-holder">${svgStr}</div>
    </div>
  </section>`;
}

function renderActiveReport() {
  const root = document.getElementById("zf-report-canvas");
  if (!root) return;
  const r = state.activeReport;
  if (!r) {
    root.innerHTML = "";
    return;
  }

  const tab = state.viewTab;

  if (tab === "mindmap") {
    root.innerHTML = `<div class="zf-article">${renderMindMapBlock(r)}</div>`;
    return;
  }

  if (tab === "charts") {
    const bars = r.plane?.spectrumChart?.bars || [];
    root.innerHTML = `<div class="zf-article">
      ${renderMindMapBlock(r)}
      <section class="zf-section">
        <div class="zf-radar-box">
          <div class="zf-radar-grid">
            <div>${renderRadarChartSvg(bars)}</div>
            <div class="zf-bar-list">
              ${bars
                .map(
                  (b) => `<div class="zf-bar-row">
                  <div class="zf-bar-label-line">
                    <span>${esc(b.label)}</span>
                    <span class="zf-bar-val">${esc(b.value)}</span>
                  </div>
                  <div class="zf-bar-track"><div class="zf-bar-fill" style="transform:scaleX(${Math.max(0, Math.min(100, Number(b.value) || 0)) / 100})"></div></div>
                </div>`
                )
                .join("")}
            </div>
          </div>
        </div>
        ${
          r.cube?.topologyGraph?.nodes?.length
            ? `<div class="zf-topology-wrap" style="margin-top:16px">
                ${renderSystemTopologySvg(r)}
              </div>`
            : ""
        }
      </section>
    </div>`;
    return;
  }

  if (tab === "refs") {
    root.innerHTML = `<div class="zf-article">${renderReferencesSection(r)}</div>`;
    return;
  }

  const bars = r.plane?.spectrumChart?.bars || [];

  root.innerHTML = `<article class="zf-article">
    <section class="zf-hero" id="sec-overview">
      <div class="zf-hero-meta">
        <span class="zf-badge zf-badge--brand">${esc(r.category || "深度百科")}</span>
        <span class="zf-badge">${(r.references || []).length} 篇实证文献</span>
      </div>
      <h1 class="zf-report-title">${esc(r.title)}</h1>
      ${r.subtitle ? `<p class="zf-report-subtitle">${esc(r.subtitle)}</p>` : ""}

      ${
        r.oneLineEssence
          ? `<div class="zf-essence-box">
              <div class="zf-essence-text">${esc(r.oneLineEssence)}</div>
            </div>`
          : ""
      }

      ${r.abstract ? `<p class="zf-abstract">${formatRichProse(r.abstract)}</p>` : ""}

      ${
        (r.hardFacts || []).length
          ? `<div class="zf-facts-panel">
              <div class="zf-facts-head">基本档案</div>
              <div class="zf-facts-grid">
                ${r.hardFacts.slice(0, 8).map((f) => `<div class="zf-fact-chip">${esc(f)}</div>`).join("")}
              </div>
            </div>`
          : ""
      }

      ${
        (r.visualAssets || []).length
          ? `<div class="zf-visual-strip">
              ${r.visualAssets
                .slice(0, 3)
                .map(
                  (v) => `<figure class="zf-visual-fig">
                  <img src="${esc(v.imageUrl)}" alt="${esc(v.title)}" loading="lazy" referrerpolicy="no-referrer"/>
                  <figcaption>${esc(v.title)}</figcaption>
                </figure>`
                )
                .join("")}
            </div>`
          : ""
      }

      ${
        (r.keyMetrics || []).length
          ? `<div class="zf-metrics-grid">
              ${r.keyMetrics
                .map(
                  (m) => `<div class="zf-metric-card">
                  <div class="zf-metric-label">${esc(m.label)}</div>
                  <div class="zf-metric-value">${esc(m.value)}</div>
                  <div class="zf-metric-note">${esc(m.note || "")} ${renderCitationBadges(m.sourceIds)}</div>
                </div>`
                )
                .join("")}
            </div>`
          : ""
      }
    </section>

    ${
      (r.point?.items?.length || r.line?.timeline?.length || r.plane?.facets?.length || r.cube?.systemLoops?.length)
        ? renderMindMapBlock(r)
        : ""
    }

    <!-- 1. POINT -->
    <section class="zf-section" id="sec-point">
      <div class="zf-sec-head">
        <div class="zf-sec-kicker zf-kicker--point">一 · 点</div>
        <h2 class="zf-sec-title">核心公理与本质界定</h2>
        ${r.point?.thesis ? `<p class="zf-sec-thesis">${formatRichProse(r.point.thesis)}</p>` : ""}
      </div>
      ${
        (r.point?.items || []).length
          ? `<div class="zf-cards-2col">
              ${(r.point?.items || [])
                .map(
                  (it) => `<div class="zf-item-card" id="card-${esc(it.id)}">
                  <div class="zf-item-top">
                    <span class="zf-item-id zf-id--point">${esc(it.id || "P")}</span>
                    ${it.tag ? `<span class="zf-item-tag">${esc(it.tag)}</span>` : ""}
                  </div>
                  <h3 class="zf-item-title">${esc(it.title)}</h3>
                  ${it.summary ? `<div class="zf-item-summary">${esc(it.summary)}</div>` : ""}
                  <p class="zf-item-prose">${formatRichProse(it.deepDive || "")} ${renderCitationBadges(it.citations)}</p>
                  ${it.anchorFormulaOrFact ? `<div class="zf-anchor-code">${esc(it.anchorFormulaOrFact)}</div>` : ""}
                </div>`
                )
                .join("")}
            </div>`
          : state.isRunning
            ? `<div class="zf-sec-pending">正在编纂本卷内容…</div>`
            : ""
      }
    </section>

    <!-- 2. LINE -->
    <section class="zf-section" id="sec-line">
      <div class="zf-sec-head">
        <div class="zf-sec-kicker zf-kicker--line">二 · 线</div>
        <h2 class="zf-sec-title">历史演进与因果脉络</h2>
        ${r.line?.thesis ? `<p class="zf-sec-thesis">${formatRichProse(r.line.thesis)}</p>` : ""}
      </div>

      ${
        !(r.line?.timeline || []).length && !(r.line?.threads || []).length && state.isRunning
          ? `<div class="zf-sec-pending">正在编纂本卷内容…</div>`
          : ""
      }

      ${
        (r.line?.timeline || []).length
          ? `<div class="zf-timeline">
              ${r.line.timeline
                .map(
                  (t, i) => `<div class="zf-tl-step" id="card-TL${i}">
                  <span class="zf-tl-era">${esc(t.eraOrYear)}</span>
                  <div class="zf-tl-title">${esc(t.title)} ${renderCitationBadges(t.citations)}</div>
                  <p class="zf-tl-detail">${formatRichProse(t.detail || "")}</p>
                  ${t.significance ? `<div class="zf-tl-sig">${esc(t.significance)}</div>` : ""}
                </div>`
                )
                .join("")}
            </div>`
          : ""
      }

      ${(r.line?.threads || [])
        .map(
          (th) => `<div class="zf-causal-card" id="card-${esc(th.id)}">
          <div class="zf-item-top">
            <span class="zf-item-id zf-id--line">${esc(th.id || "L")}</span>
            ${th.lineType ? `<span class="zf-item-tag">${esc(th.lineType)}</span>` : ""}
          </div>
          <h3 class="zf-item-title">${esc(th.title)}</h3>
          ${
            (th.causalChain || []).length
              ? `<div class="zf-chain-flow">
                  ${th.causalChain
                    .map(
                      (step, idx) =>
                        `<span class="zf-chain-node">${esc(step)}</span>${
                          idx < th.causalChain.length - 1 ? `<span class="zf-chain-arrow">→</span>` : ""
                        }`
                    )
                    .join("")}
                </div>`
              : ""
          }
          <p class="zf-item-prose">${formatRichProse(th.deepDive || "")} ${renderCitationBadges(th.citations)}</p>
        </div>`
        )
        .join("")}
    </section>

      <!-- 3. PLANE -->
    <section class="zf-section" id="sec-plane">
      <div class="zf-sec-head">
        <div class="zf-sec-kicker zf-kicker--plane">三 · 面</div>
        <h2 class="zf-sec-title">多维格局与量化对照</h2>
        ${r.plane?.thesis ? `<p class="zf-sec-thesis">${formatRichProse(r.plane.thesis)}</p>` : ""}
      </div>

      ${
        !(r.plane?.facets || []).length && state.isRunning
          ? `<div class="zf-sec-pending">正在编纂本卷内容…</div>`
          : ""
      }

      <div class="zf-cards-2col">
        ${(r.plane?.facets || [])
          .map(
            (fc) => `<div class="zf-item-card" id="card-${esc(fc.id)}">
            <div class="zf-item-top">
              <span class="zf-item-id zf-id--plane">${esc(fc.id || "M")}</span>
              ${fc.shareOrWeight ? `<span class="zf-item-tag">${esc(fc.shareOrWeight)}</span>` : ""}
            </div>
            <h3 class="zf-item-title">${esc(fc.title)}</h3>
            <p class="zf-item-prose">${formatRichProse(fc.deepDive || "")} ${renderCitationBadges(fc.citations)}</p>
            ${
              fc.pros || fc.cons
                ? `<div class="zf-pros-cons">
                    ${fc.pros ? `<div class="zf-pro-box"><strong>优势：</strong>${esc(fc.pros)}</div>` : ""}
                    ${fc.cons ? `<div class="zf-con-box"><strong>局限：</strong>${esc(fc.cons)}</div>` : ""}
                  </div>`
                : ""
            }
          </div>`
          )
          .join("")}
      </div>

      ${
        bars.length
          ? `<div class="zf-radar-box">
              <div class="zf-radar-grid">
                <div>${renderRadarChartSvg(bars)}</div>
                <div class="zf-bar-list">
                  ${bars
                    .map(
                      (b) => `<div class="zf-bar-row">
                      <div class="zf-bar-label-line">
                        <span>${esc(b.label)}</span>
                        <span class="zf-bar-val">${esc(b.value)}</span>
                      </div>
                      <div class="zf-bar-track"><div class="zf-bar-fill" style="transform:scaleX(${Math.max(0, Math.min(100, Number(b.value) || 0)) / 100})"></div></div>
                    </div>`
                    )
                    .join("")}
                </div>
              </div>
            </div>`
          : ""
      }

      ${
        r.plane?.comparisonTable?.columns?.length
          ? `<div class="zf-table-wrap">
              <table class="zf-table">
                <thead>
                  <tr>${r.plane.comparisonTable.columns.map((c) => `<th>${esc(c)}</th>`).join("")}</tr>
                </thead>
                <tbody>
                  ${(r.plane.comparisonTable.rows || [])
                    .map((row) => `<tr>${(Array.isArray(row) ? row : []).map((cell) => `<td>${esc(cell)}</td>`).join("")}</tr>`)
                    .join("")}
                </tbody>
              </table>
            </div>`
          : ""
      }
    </section>

    <!-- 4. CUBE -->
    <section class="zf-section" id="sec-cube">
      <div class="zf-sec-head">
        <div class="zf-sec-kicker zf-kicker--cube">四 · 体</div>
        <h2 class="zf-sec-title">系统拓扑与行动蓝图</h2>
        ${r.cube?.thesis ? `<p class="zf-sec-thesis">${formatRichProse(r.cube.thesis)}</p>` : ""}
      </div>

      ${
        !(r.cube?.systemLoops || []).length && !(r.cube?.topologyGraph?.nodes || []).length && state.isRunning
          ? `<div class="zf-sec-pending">正在编纂本卷内容…</div>`
          : ""
      }

      ${
        r.cube?.topologyGraph?.nodes?.length
          ? `<div class="zf-topology-wrap">
              ${renderSystemTopologySvg(r)}
            </div>`
          : ""
      }

      ${
        (r.cube?.systemLoops || []).length
          ? `<div class="zf-cards-2col" style="margin-top:16px">
              ${r.cube.systemLoops
                .map(
                  (lp) => `<div class="zf-item-card" id="card-${esc(lp.id)}">
                  <div class="zf-item-top">
                    <span class="zf-item-id zf-id--cube">${esc(lp.id || "S")}</span>
                    ${lp.loopType ? `<span class="zf-item-tag">${esc(lp.loopType)}</span>` : ""}
                  </div>
                  <h3 class="zf-item-title">${esc(lp.title)}</h3>
                  ${
                    (lp.cycleNodes || []).length
                      ? `<div class="zf-chain-flow">
                          ${lp.cycleNodes.map((n) => `<span class="zf-chain-node">${esc(n)}</span><span class="zf-chain-arrow">↻</span>`).join("")}
                        </div>`
                      : ""
                  }
                  <p class="zf-item-prose">${formatRichProse(lp.deepDive || "")} ${renderCitationBadges(lp.citations)}</p>
                </div>`
                )
                .join("")}
            </div>`
          : ""
      }

      ${
        (r.cube?.actionBlueprint || []).length
          ? `<div class="zf-blueprint-grid">
              ${r.cube.actionBlueprint
                .map(
                  (bp) => `<div class="zf-bp-card">
                  <div class="zf-bp-phase">${esc(bp.phase)}</div>
                  <div class="zf-bp-title">${esc(bp.title)}</div>
                  <ul class="zf-bp-actions">
                    ${(bp.actions || []).map((a) => `<li>${esc(a)}</li>`).join("")}
                  </ul>
                  ${bp.deliverableOrMetric ? `<div class="zf-bp-metric">${esc(bp.deliverableOrMetric)}</div>` : ""}
                </div>`
                )
                .join("")}
            </div>`
          : ""
      }
    </section>

    ${renderReferencesSection(r)}
  </article>`;
}

function renderReferencesSection(r) {
  return `<section class="zf-section" id="sec-refs">
    <div class="zf-sec-head">
      <h2 class="zf-sec-title">实证文献 (${(r.references || []).length})</h2>
    </div>
    <div class="zf-refs-summary-grid">
      <div>${renderSourceDonutSvg(r.references || [])}</div>
      <div class="zf-ref-list">
        ${(r.references || [])
          .map(
            (ref) => `<div class="zf-ref-card" id="ref-card-${esc(ref.id)}">
            <div class="zf-ref-head">
              <span class="zf-ref-id">[${esc(ref.id)}]</span>
              <span class="zf-ref-badge">${esc(ref.verificationBadge || ref.kind || "文献")}</span>
              ${
                ref.url
                  ? `<a class="zf-ref-title" href="${esc(ref.url)}" target="_blank" rel="noopener noreferrer">${esc(ref.title)} ↗</a>`
                  : `<span class="zf-ref-title">${esc(ref.title)}</span>`
              }
            </div>
            <div class="zf-ref-meta">${esc(ref.authors || "")} ${ref.year ? `· ${esc(ref.year)}` : ""} ${ref.venue ? `· ${esc(ref.venue)}` : ""}</div>
            ${ref.snippet ? `<div class="zf-ref-snippet">${esc(ref.snippet)}</div>` : ""}
          </div>`
          )
          .join("")}
      </div>
    </div>
  </section>`;
}

function renderLiveProgress(prog) {
  const box = document.getElementById("zf-live-box");
  if (!box) return;
  if (!prog) {
    box.hidden = true;
    box.innerHTML = "";
    return;
  }
  box.hidden = false;
  box.innerHTML = `
    <div class="zf-live-head">
      <div class="zf-live-msg"><span class="zf-spinner"></span><span>${esc(prog.message || "正在生成…")}</span></div>
      <button type="button" class="zf-mini-btn" id="btn-cancel-job">取消</button>
    </div>`;
}

function partialFingerprint(r) {
  if (!r) return "";
  return [
    r.title || "",
    r.abstract ? r.abstract.length : 0,
    (r.hardFacts || []).length,
    (r.references || []).length,
    (r.point?.items || []).length,
    (r.line?.timeline || []).length,
    (r.line?.threads || []).length,
    (r.plane?.facets || []).length,
    (r.cube?.systemLoops || []).length,
    (r.cube?.topologyGraph?.nodes || []).length
  ].join("|");
}

async function triggerResearch() {
  if (state.isRunning) return;
  const qEl = document.getElementById("zf-query-input");
  const modeEl = document.getElementById("zf-mode-select");
  const query = String(qEl?.value || "").trim();
  if (!query) {
    qEl?.focus();
    return;
  }

  state.isRunning = true;
  state.abortCtrl = new AbortController();
  const submitBtn = document.getElementById("zf-submit-btn");
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = "生成中…";
  }

  // Immediately switch canvas to the new topic so the user never stares at the old article
  state.activeReport = {
    id: `live-${Date.now()}`,
    query,
    title: query,
    subtitle: "正在实时检索权威文献并编纂四维长卷…",
    category: "实时编纂中",
    abstract: "",
    hardFacts: [],
    visualAssets: [],
    keyMetrics: [],
    point: { thesis: "", items: [] },
    line: { thesis: "", timeline: [], threads: [] },
    plane: { thesis: "", facets: [], spectrumChart: { bars: [] } },
    cube: { thesis: "", systemLoops: [], actionBlueprint: [] },
    references: []
  };
  state.mindMapCollapsed.clear();
  state.viewTab = "all";
  updateViewTabButtons();
  renderVaultSidebar();
  renderActiveReport();
  window.scrollTo({ top: 0, behavior: "smooth" });

  renderLiveProgress({ message: `正在检索「${query}」并编纂全息长卷…` });

  const params = {
    query,
    mode: modeEl?.value || "encyclopedia",
    depth: "standard",
    routeId: state.selectedRouteId
  };

  let lastFp = "";
  const handleProgress = (p) => {
    renderLiveProgress(p);
    if (p?.partialReport) {
      const fp = partialFingerprint(p.partialReport);
      if (fp !== lastFp) {
        lastFp = fp;
        state.activeReport = p.partialReport;
        renderActiveReport();
      }
    }
  };

  try {
    let report;
    if (String(state.selectedRouteId).startsWith("copilot-bridge::") && state.env?.localCopilotConnected) {
      try {
        report = await runLocalCopilotResearch(
          state.env.localBridgeUrl,
          params,
          handleProgress,
          state.abortCtrl.signal
        );
      } catch (localErr) {
        if (state.abortCtrl?.signal.aborted) throw localErr;
        handleProgress({ message: "本机通道异常，已自动切换至云端引擎继续生成…" });
        report = await runBrowserCloudResearch(params, state.env, handleProgress, state.abortCtrl.signal);
      }
    } else {
      report = await runBrowserCloudResearch(
        params,
        state.env,
        handleProgress,
        state.abortCtrl.signal
      );
    }

    if (report) {
      hydratedCache.set(report.id, report);
      saveReportToUserVault(report);
      state.activeReport = report;
      state.mindMapCollapsed.clear();
      state.viewTab = "all";
      updateViewTabButtons();
      renderVaultSidebar();
      renderActiveReport();
    }
  } catch (err) {
    if (!state.abortCtrl?.signal.aborted) {
      showToast(err.message || "请求未完成，请重试");
    }
  } finally {
    state.isRunning = false;
    state.abortCtrl = null;
    renderLiveProgress(null);
    renderActiveReport();
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = "知否";
    }
  }
}

function updateViewTabButtons() {
  document.querySelectorAll("[data-view-tab]").forEach((btn) => {
    btn.classList.toggle("is-active", btn.getAttribute("data-view-tab") === state.viewTab);
  });
}

function downloadCurrentReportHtml() {
  if (!state.activeReport) return;
  const html = buildStandaloneRichHtml(state.activeReport);
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `知否-${state.activeReport.query || "研报"}.html`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function downloadCurrentMindMapSvg() {
  if (!state.activeReport) return;
  const svgStr = renderMindMapSvg(state.activeReport, {
    layout: state.mindMapMode,
    collapsed: getCollapsedMap()
  });
  const blob = new Blob([svgStr], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `知否导图-${state.activeReport.query || "图谱"}.svg`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function bindEvents() {
  document.getElementById("zf-theme-btn")?.addEventListener("click", () => {
    applyTheme(state.theme === "dark" ? "light" : "dark");
  });

  document.getElementById("zf-model-select")?.addEventListener("change", (e) => {
    state.selectedRouteId = e.target.value;
    saveUserModelConfig({ preferredRouteV2: state.selectedRouteId });
  });

  document.getElementById("zf-search-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    triggerResearch();
  });

  document.querySelectorAll("[data-quick-topic]").forEach((chip) => {
    chip.addEventListener("click", async () => {
      const topic = chip.getAttribute("data-quick-topic") || "";
      const mode = chip.getAttribute("data-quick-mode") || "encyclopedia";
      const qEl = document.getElementById("zf-query-input");
      const mEl = document.getElementById("zf-mode-select");
      if (qEl) qEl.value = topic;
      if (mEl) mEl.value = mode;
      const existing = getAllReports().find((r) => r.query === topic);
      if (existing) {
        const full = await ensureFullReport(existing);
        state.activeReport = full || existing;
        state.mindMapCollapsed.clear();
        renderVaultSidebar();
        renderActiveReport();
      } else {
        triggerResearch();
      }
    });
  });

  document.getElementById("zf-vault-search")?.addEventListener("input", (e) => {
    state.vaultFilter = e.target.value || "";
    renderVaultSidebar();
  });

  document.getElementById("zf-vault-list")?.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-report-id]");
    if (!btn) return;
    const id = btn.getAttribute("data-report-id");
    const found = getAllReports().find((r) => r.id === id);
    if (found) {
      const full = await ensureFullReport(found);
      state.activeReport = full || found;
      state.mindMapCollapsed.clear();
      renderVaultSidebar();
      renderActiveReport();
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  });

  document.querySelectorAll("[data-view-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.viewTab = btn.getAttribute("data-view-tab") || "all";
      updateViewTabButtons();
      renderActiveReport();
    });
  });

  document.getElementById("zf-export-html-btn")?.addEventListener("click", downloadCurrentReportHtml);

  document.body.addEventListener("click", (e) => {
    const modeBtn = e.target.closest("[data-mm-mode]");
    if (modeBtn) {
      state.mindMapMode = modeBtn.getAttribute("data-mm-mode");
      renderActiveReport();
      return;
    }

    if (e.target.closest("#btn-download-mm-svg")) {
      downloadCurrentMindMapSvg();
      return;
    }

    if (e.target.closest("#btn-cancel-job")) {
      state.abortCtrl?.abort();
      return;
    }

    const branchEl = e.target.closest("[data-branch]");
    if (branchEl) {
      const key = branchEl.getAttribute("data-branch");
      if (state.mindMapCollapsed.has(key)) state.mindMapCollapsed.delete(key);
      else state.mindMapCollapsed.add(key);
      renderActiveReport();
      return;
    }

    const jumpSecEl = e.target.closest("[data-jump]");
    if (jumpSecEl) {
      const targetId = jumpSecEl.getAttribute("data-jump");
      if (state.viewTab !== "all") {
        state.viewTab = "all";
        updateViewTabButtons();
        renderActiveReport();
      }
      setTimeout(() => {
        document.getElementById(targetId)?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 40);
      return;
    }

    const citeChip = e.target.closest("[data-cite-jump]");
    if (citeChip) {
      const refId = citeChip.getAttribute("data-cite-jump");
      if (state.viewTab !== "all" && state.viewTab !== "refs") {
        state.viewTab = "all";
        updateViewTabButtons();
        renderActiveReport();
      }
      setTimeout(() => {
        const el = document.getElementById(`ref-card-${refId}`);
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
          el.classList.remove("is-flash");
          void el.offsetWidth;
          el.classList.add("is-flash");
        }
      }, 40);
    }
  });

  const modal = document.getElementById("zf-settings-modal");
  document.getElementById("zf-settings-btn")?.addEventListener("click", () => {
    const cfg = loadUserModelConfig();
    document.getElementById("cfg-qwen-key").value = cfg.qwenApiKey || "";
    document.getElementById("cfg-gh-token").value = cfg.githubToken || "";
    document.getElementById("cfg-dash-key").value = cfg.dashscopeKey || "";
    document.getElementById("cfg-local-url").value = cfg.localBridgeUrl || "http://127.0.0.1:3080/wanwu-bida/api";
    modal.hidden = false;
  });

  document.getElementById("zf-modal-close")?.addEventListener("click", () => {
    modal.hidden = true;
  });

  modal?.addEventListener("click", (e) => {
    if (e.target === modal) modal.hidden = true;
  });

  document.getElementById("zf-settings-save")?.addEventListener("click", async () => {
    saveUserModelConfig({
      qwenApiKey: document.getElementById("cfg-qwen-key").value.trim(),
      githubToken: document.getElementById("cfg-gh-token").value.trim(),
      dashscopeKey: document.getElementById("cfg-dash-key").value.trim(),
      localBridgeUrl: document.getElementById("cfg-local-url").value.trim() || "http://127.0.0.1:3080/wanwu-bida/api"
    });
    modal.hidden = true;
    state.env = await probeEnvironment();
    renderModelSelector();
    showToast("配置已保存");
  });
}

async function bootstrap() {
  applyTheme(state.theme);
  const logoSlot = document.getElementById("zf-brand-logo");
  if (logoSlot) logoSlot.innerHTML = getZhiFouLogoSvg(28);

  state.userVault = loadUserVault();
  bindEvents();

  const [exemplarData, env] = await Promise.all([
    fetch("./data/exemplars.json").then((r) => (r.ok ? r.json() : [])).catch(() => []),
    probeEnvironment()
  ]);

  state.exemplars = Array.isArray(exemplarData)
    ? exemplarData
    : Array.isArray(exemplarData?.reports)
      ? exemplarData.reports
      : [];
  state.env = env;

  const urlParams = new URLSearchParams(window.location.search);
  const tabParam = urlParams.get("tab");
  if (tabParam && ["all", "mindmap", "charts", "refs"].includes(tabParam)) {
    state.viewTab = tabParam;
  }
  const all = getAllReports();
  const qParam = urlParams.get("q");
  const matchedByQ = qParam ? all.find((r) => r.query === qParam || String(r.title || "").includes(qParam)) : null;
  const pick = matchedByQ || env.localInitialReport || all[0] || null;
  state.activeReport = await ensureFullReport(pick);

  updateViewTabButtons();
  renderModelSelector();
  renderVaultSidebar();
  renderActiveReport();
}

bootstrap();
