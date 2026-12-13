/* 知否 ZhiFou · 全息图形引擎（交互式思维导图 / 多维雷达图 / 耦合拓扑图 / 实证信源环图 / 富格式 HTML 导出） */

export function escHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function getZhiFouLogoSvg(size = 32) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 200 200" fill="none" aria-hidden="true">
    <g stroke="currentColor" stroke-width="4.6" stroke-linecap="butt" stroke-linejoin="miter">
      <polyline points="16,18 66,47 145,47"/>
      <line x1="66" y1="92.25" x2="145" y2="92.25"/>
      <polyline points="100,47 100,137.5 145,137.5"/>
      <line x1="100" y1="137.5" x2="22" y2="182.5"/>
    </g>
    <polygon points="143.5,44.9 185.5,20.65 185.5,163.85 143.5,139.6" fill="currentColor"/>
  </svg>`;
}

export function extractMindMapData(report) {
  const root = String(report?.query || report?.title || "核心命题").slice(0, 18);
  return {
    root,
    branches: [
      {
        id: "point",
        label: "一、点 · 原点公理",
        anchor: "sec-point",
        color: "#0f766e",
        tint: "rgba(15,118,110,0.10)",
        children: (report?.point?.items || []).slice(0, 5).map((p) => ({
          id: p.id || "P",
          title: String(p.title || "").slice(0, 22),
          tag: String(p.tag || p.epistemicType || "").slice(0, 10)
        }))
      },
      {
        id: "line",
        label: "二、线 · 演化因果",
        anchor: "sec-line",
        color: "#3730a3",
        tint: "rgba(55,48,163,0.10)",
        children: [
          ...(report?.line?.threads || []).slice(0, 3).map((t) => ({
            id: t.id || "L",
            title: String(t.title || "").slice(0, 22),
            tag: String(t.lineType || "因果线").slice(0, 10)
          })),
          ...(report?.line?.timeline || []).slice(0, 2).map((tl, idx) => ({
            id: `T${idx + 1}`,
            title: `${String(tl.eraOrYear || "").slice(0, 9)} ${String(tl.title || "").slice(0, 14)}`.trim(),
            tag: "里程碑"
          }))
        ].slice(0, 5)
      },
      {
        id: "plane",
        label: "三、面 · 全景对标",
        anchor: "sec-plane",
        color: "#b45309",
        tint: "rgba(180,83,9,0.10)",
        children: (report?.plane?.facets || []).slice(0, 4).map((f) => ({
          id: f.id || "M",
          title: String(f.title || "").slice(0, 22),
          tag: String(f.shareOrWeight || "").slice(0, 10)
        }))
      },
      {
        id: "cube",
        label: "四、体 · 系统方案",
        anchor: "sec-cube",
        color: "#9f1239",
        tint: "rgba(159,18,57,0.10)",
        children: [
          ...(report?.cube?.systemLoops || []).slice(0, 2).map((s) => ({
            id: s.id || "S",
            title: String(s.title || "").slice(0, 21),
            tag: String(s.loopType || "反馈环").slice(0, 8)
          })),
          ...(report?.cube?.actionBlueprint || []).slice(0, 3).map((b, bi) => ({
            id: `A${bi + 1}`,
            title: `${String(b.phase || "").slice(0, 6)}：${String(b.title || "").slice(0, 15)}`,
            tag: "落地阶段"
          }))
        ].slice(0, 5)
      }
    ]
  };
}

export function renderMindMapSvg(report, options = {}) {
  const { layout = "tree", collapsed = {}, zoom = 1 } = options;
  const tree = extractMindMapData(report);

  if (layout === "radial") {
    const W = 880;
    const H = 560;
    const cx = W / 2;
    const cy = H / 2;
    const quadAngles = [-2.45, -0.68, 0.68, 2.45];
    const parts = [];

    // Subtle orbital rings
    parts.push(`<circle cx="${cx}" cy="${cy}" r="118" fill="none" stroke="var(--border-subtle)" stroke-dasharray="4 4"/>`);
    parts.push(`<circle cx="${cx}" cy="${cy}" r="224" fill="none" stroke="var(--border-subtle)" stroke-dasharray="3 5"/>`);

    tree.branches.forEach((br, bi) => {
      const baseAngle = quadAngles[bi];
      const bx = cx + Math.cos(baseAngle) * 132;
      const by = cy + Math.sin(baseAngle) * 112;
      const isCol = Boolean(collapsed[br.id]);

      parts.push(
        `<path d="M ${cx} ${cy} Q ${(cx + bx) / 2} ${cy}, ${bx.toFixed(1)} ${by.toFixed(1)}" fill="none" stroke="${br.color}" stroke-width="2.4" opacity="0.85"/>`
      );

      if (!isCol) {
        const kids = br.children;
        const spread = 0.85;
        kids.forEach((ch, ci) => {
          const offset = kids.length === 1 ? 0 : -spread / 2 + (spread * ci) / (kids.length - 1);
          const ang = baseAngle + offset;
          const lx = cx + Math.cos(ang) * 265;
          const ly = cy + Math.sin(ang) * 212;
          const alignRight = Math.cos(ang) >= 0;
          const boxX = alignRight ? lx : lx - 172;
          parts.push(
            `<path d="M ${bx.toFixed(1)} ${by.toFixed(1)} Q ${(bx + lx) / 2} ${ly.toFixed(1)}, ${lx.toFixed(1)} ${ly.toFixed(1)}" fill="none" stroke="${br.color}" stroke-width="1.4" opacity="0.48"/>`
          );
          parts.push(
            `<g class="zf-mm-leaf" data-jump="${escHtml(br.anchor)}" transform="translate(${boxX.toFixed(1)}, ${(ly - 13).toFixed(1)})" style="cursor:pointer">
              <rect width="172" height="26" rx="6" fill="var(--bg-surface)" stroke="${br.color}" stroke-opacity="0.45"/>
              <text x="10" y="17" fill="var(--ink-strong)" font-size="11.2" font-weight="550">${escHtml(`${ch.id} ${ch.title}`.slice(0, 15))}</text>
            </g>`
          );
        });
      }

      parts.push(
        `<g class="zf-mm-toggle" data-branch="${escHtml(br.id)}" transform="translate(${(bx - 68).toFixed(1)}, ${(by - 15).toFixed(1)})" style="cursor:pointer">
          <rect width="136" height="30" rx="15" fill="${br.color}"/>
          <text x="68" y="19.5" text-anchor="middle" fill="#ffffff" font-size="11.8" font-weight="700">${escHtml(br.label)} ${isCol ? "+" : "−"}</text>
        </g>`
      );
    });

    parts.push(
      `<g transform="translate(${cx - 78}, ${cy - 23})">
        <rect width="156" height="46" rx="12" fill="#0f766e"/>
        <text x="78" y="28" text-anchor="middle" fill="#ffffff" font-size="14" font-weight="800">${escHtml(tree.root)}</text>
      </g>`
    );

    const scaledW = Math.round(W * zoom);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" style="width:${scaledW}px;max-width:100%;height:auto">${parts.join("")}</svg>`;
  }

  // Default: Horizontal Structured Bézier Mind Map
  let totalRows = 0;
  tree.branches.forEach((br) => {
    totalRows += collapsed[br.id] ? 1 : Math.max(1, br.children.length);
  });
  const rowH = 36;
  const H = Math.max(320, totalRows * rowH + 56);
  const W = 940;
  const rx = 106;
  const ry = H / 2;
  let curY = 30;
  const els = [];

  tree.branches.forEach((br) => {
    const isCol = Boolean(collapsed[br.id]);
    const count = isCol ? 1 : Math.max(1, br.children.length);
    const spanH = count * rowH;
    const dy = curY + spanH / 2 - rowH / 2 + 13;
    const dx = 324;

    els.push(
      `<path d="M ${rx + 78} ${ry} C ${rx + 145} ${ry}, ${dx - 92} ${dy}, ${dx - 72} ${dy}" fill="none" stroke="${br.color}" stroke-width="2.3" opacity="0.82"/>`
    );

    els.push(
      `<g class="zf-mm-toggle" data-branch="${escHtml(br.id)}" transform="translate(${dx - 72}, ${dy - 15})" style="cursor:pointer">
        <rect width="144" height="30" rx="15" fill="${br.color}"/>
        <text x="72" y="19.5" text-anchor="middle" fill="#ffffff" font-size="12" font-weight="700">${escHtml(br.label)} ${isCol ? "+" : "−"}</text>
      </g>`
    );

    if (!isCol) {
      br.children.forEach((ch, idx) => {
        const ly = curY + idx * rowH + 13;
        const lx = 528;
        els.push(
          `<path d="M ${dx + 72} ${dy} C ${dx + 112} ${dy}, ${lx - 38} ${ly}, ${lx} ${ly}" fill="none" stroke="${br.color}" stroke-width="1.5" opacity="0.46"/>`
        );
        els.push(
          `<g class="zf-mm-leaf" data-jump="${escHtml(br.anchor)}" transform="translate(${lx}, ${ly - 13.5})" style="cursor:pointer">
            <rect width="390" height="27" rx="7" fill="var(--bg-surface)" stroke="${br.color}" stroke-opacity="0.42"/>
            <circle cx="13" cy="13.5" r="3.8" fill="${br.color}"/>
            <text x="24" y="17.8" fill="var(--ink-strong)" font-size="12" font-weight="600">${escHtml(`${ch.id} · ${ch.title}`)}</text>
            ${
              ch.tag
                ? `<text x="378" y="17.5" text-anchor="end" fill="var(--ink-muted)" font-size="10.5">${escHtml(ch.tag)}</text>`
                : ""
            }
          </g>`
        );
      });
    }

    curY += spanH + 8;
  });

  els.push(
    `<g transform="translate(${rx - 78}, ${ry - 22})">
      <rect width="156" height="44" rx="11" fill="#0f766e"/>
      <text x="78" y="27" text-anchor="middle" fill="#ffffff" font-size="14" font-weight="800">${escHtml(tree.root)}</text>
    </g>`
  );

  const scaledW = Math.round(W * zoom);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" style="width:${scaledW}px;max-width:100%;height:auto">${els.join("")}</svg>`;
}

export function renderRadarChartSvg(bars = []) {
  if (!Array.isArray(bars) || bars.length < 3) return "";
  const items = bars.slice(0, 6);
  const N = items.length;
  const W = 330;
  const H = 296;
  const cx = W / 2;
  const cy = H / 2 + 4;
  const R = 98;

  const rings = [0.25, 0.5, 0.75, 1]
    .map((lv) => {
      const pts = items
        .map((_, i) => {
          const ang = -Math.PI / 2 + (2 * Math.PI * i) / N;
          return `${(cx + Math.cos(ang) * R * lv).toFixed(1)},${(cy + Math.sin(ang) * R * lv).toFixed(1)}`;
        })
        .join(" ");
      return `<polygon points="${pts}" fill="none" stroke="var(--border-default)" stroke-width="1"/>`;
    })
    .join("");

  const axes = items
    .map((it, i) => {
      const ang = -Math.PI / 2 + (2 * Math.PI * i) / N;
      const x2 = cx + Math.cos(ang) * R;
      const y2 = cy + Math.sin(ang) * R;
      const lx = cx + Math.cos(ang) * (R + 28);
      const ly = cy + Math.sin(ang) * (R + 20);
      return `<line x1="${cx}" y1="${cy}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="var(--border-subtle)"/>
        <text x="${lx.toFixed(1)}" y="${(ly + 4).toFixed(1)}" text-anchor="middle" fill="var(--ink-secondary)" font-size="11" font-weight="600">${escHtml(String(it.label || "").slice(0, 8))}</text>`;
    })
    .join("");

  const coords = items.map((it, i) => {
    const val = Math.max(12, Math.min(100, Number(it.value) || 68)) / 100;
    const ang = -Math.PI / 2 + (2 * Math.PI * i) / N;
    return {
      x: cx + Math.cos(ang) * R * val,
      y: cy + Math.sin(ang) * R * val,
      raw: Math.round(val * 100)
    };
  });

  const polyPts = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
  const dots = coords
    .map(
      (c) =>
        `<circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="4" fill="#0f766e" stroke="var(--bg-surface)" stroke-width="1.5"/>`
    )
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" style="width:100%;max-width:330px;height:auto;margin:0 auto;display:block">
    ${rings}
    ${axes}
    <polygon points="${polyPts}" fill="rgba(15,118,110,0.20)" stroke="#0f766e" stroke-width="2.2"/>
    ${dots}
  </svg>`;
}

export function renderSystemTopologySvg(report) {
  const topo = report?.cube?.topologyGraph;
  const rawNodes = Array.isArray(topo?.nodes) && topo.nodes.length >= 3 ? topo.nodes.slice(0, 10) : [];
  const rawEdges = Array.isArray(topo?.edges) ? topo.edges : [];
  if (!rawNodes.length) return "";

  const W = 860;
  const H = 320;
  const cx = W / 2;
  const cy = H / 2;
  const rx = 285;
  const ry = 108;

  const colorForGroup = (g) => {
    if (g === "point") return "#0f766e";
    if (g === "line") return "#3730a3";
    if (g === "plane") return "#b45309";
    return "#9f1239";
  };

  const posMap = new Map();
  const positioned = rawNodes.map((n, idx) => {
    const ang = -Math.PI / 2 + (2 * Math.PI * idx) / rawNodes.length;
    const x = cx + Math.cos(ang) * rx;
    const y = cy + Math.sin(ang) * ry;
    const item = { ...n, x, y, color: colorForGroup(n.group) };
    posMap.set(n.id, item);
    return item;
  });

  const spokes = positioned
    .map(
      (n) =>
        `<line x1="${cx}" y1="${cy}" x2="${n.x.toFixed(1)}" y2="${n.y.toFixed(1)}" stroke="var(--border-subtle)" stroke-width="1.2"/>`
    )
    .join("");

  const edgeSvg = rawEdges
    .map((e) => {
      const s = posMap.get(e.from);
      const t = posMap.get(e.to);
      if (!s || !t) return "";
      const mx = (s.x + t.x) / 2;
      const my = (s.y + t.y) / 2;
      return `<g>
        <line x1="${s.x.toFixed(1)}" y1="${s.y.toFixed(1)}" x2="${t.x.toFixed(1)}" y2="${t.y.toFixed(1)}" stroke="var(--border-strong)" stroke-width="1.5" stroke-dasharray="4 3"/>
        ${
          e.relation
            ? `<text x="${mx.toFixed(1)}" y="${(my - 5).toFixed(1)}" text-anchor="middle" fill="var(--ink-muted)" font-size="10.5">${escHtml(String(e.relation).slice(0, 10))}</text>`
            : ""
        }
      </g>`;
    })
    .join("");

  const nodeSvg = positioned
    .map(
      (n) => `<g transform="translate(${(n.x - 62).toFixed(1)}, ${(n.y - 16).toFixed(1)})">
        <rect width="124" height="32" rx="8" fill="var(--bg-surface)" stroke="${n.color}" stroke-width="1.6"/>
        <circle cx="13" cy="16" r="4" fill="${n.color}"/>
        <text x="23" y="20" fill="var(--ink-strong)" font-size="11.5" font-weight="650">${escHtml(String(n.label || "").slice(0, 8))}</text>
      </g>`
    )
    .join("");

  const centerTitle = String(report?.query || report?.title || "系统核心").slice(0, 8);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block">
    <ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="none" stroke="var(--border-subtle)" stroke-dasharray="5 5"/>
    ${spokes}
    ${edgeSvg}
    <g transform="translate(${cx - 64}, ${cy - 22})">
      <rect width="128" height="44" rx="22" fill="#0f766e"/>
      <text x="64" y="27" text-anchor="middle" fill="#ffffff" font-size="13" font-weight="750">${escHtml(centerTitle)}</text>
    </g>
    ${nodeSvg}
  </svg>`;
}

export function renderSourceDonutSvg(references = []) {
  const counts = {
    paper: 0,
    book: 0,
    encyclopedia: 0,
    web: 0
  };
  for (const r of references) {
    if (r.kind === "paper") counts.paper += 1;
    else if (r.kind === "book") counts.book += 1;
    else if (r.kind === "encyclopedia") counts.encyclopedia += 1;
    else counts.web += 1;
  }
  const total = Math.max(1, references.length);
  const segments = [
    { key: "学术论文 / DOI", count: counts.paper, color: "#0f766e" },
    { key: "权威中英百科", count: counts.encyclopedia, color: "#3730a3" },
    { key: "馆藏经典专著", count: counts.book, color: "#b45309" },
    { key: "行业/网页实证", count: counts.web, color: "#64748b" }
  ].filter((s) => s.count > 0);

  const R = 58;
  const C = 2 * Math.PI * R;
  let offset = 0;
  const arcs = segments
    .map((s) => {
      const len = (s.count / total) * C;
      const svg = `<circle cx="80" cy="80" r="${R}" fill="none" stroke="${s.color}" stroke-width="18" stroke-dasharray="${len.toFixed(2)} ${(C - len).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 80 80)"/>`;
      offset += len;
      return svg;
    })
    .join("");

  const legend = segments
    .map(
      (s) =>
        `<div style="display:flex;align-items:center;justify-content:space-between;font-size:12.5px;padding:3px 0">
          <span style="display:inline-flex;align-items:center;gap:7px;color:var(--ink-body)">
            <i style="width:9px;height:9px;border-radius:50%;background:${s.color};display:inline-block"></i>
            ${escHtml(s.key)}
          </span>
          <strong style="color:var(--ink-strong)">${s.count} 条 (${Math.round((s.count / total) * 100)}%)</strong>
        </div>`
    )
    .join("");

  return {
    donutSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160" style="width:152px;height:152px;display:block;margin:0 auto">
      <circle cx="80" cy="80" r="${R}" fill="none" stroke="var(--border-subtle)" stroke-width="18"/>
      ${arcs}
      <text x="80" y="76" text-anchor="middle" fill="var(--ink-strong)" font-size="22" font-weight="800">${references.length}</text>
      <text x="80" y="95" text-anchor="middle" fill="var(--ink-muted)" font-size="11" font-weight="600">可核验信源</text>
    </svg>`,
    legendHtml: legend
  };
}

export function renderDimensionCompassSvg(report) {
  const p = Math.min(100, (report?.point?.items?.length || 0) * 24);
  const l = Math.min(100, ((report?.line?.threads?.length || 0) + (report?.line?.timeline?.length || 0)) * 15);
  const m = Math.min(100, ((report?.plane?.facets?.length || 0) * 24) + (report?.plane?.comparisonTable ? 22 : 0));
  const s = Math.min(100, ((report?.cube?.systemLoops?.length || 0) + (report?.cube?.actionBlueprint?.length || 0)) * 18);
  const vals = [p || 75, l || 75, m || 75, s || 75];
  const cx = 96;
  const cy = 84;
  const R = 54;
  const labels = ["点", "线", "面", "体"];
  const pts = vals
    .map((v, i) => {
      const ang = -Math.PI / 2 + (Math.PI / 2) * i;
      const r = (Math.max(30, v) / 100) * R;
      return `${(cx + Math.cos(ang) * r).toFixed(1)},${(cy + Math.sin(ang) * r).toFixed(1)}`;
    })
    .join(" ");

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 168" style="width:100%;height:auto;display:block">
    <polygon points="${cx},${cy - R} ${cx + R},${cy} ${cx},${cy + R} ${cx - R},${cy}" fill="none" stroke="var(--border-default)"/>
    <polygon points="${cx},${cy - R * 0.5} ${cx + R * 0.5},${cy} ${cx},${cy + R * 0.5} ${cx - R * 0.5},${cy}" fill="none" stroke="var(--border-subtle)"/>
    <line x1="${cx}" y1="${cy - R}" x2="${cx}" y2="${cy + R}" stroke="var(--border-subtle)"/>
    <line x1="${cx - R}" y1="${cy}" x2="${cx + R}" y2="${cy}" stroke="var(--border-subtle)"/>
    <polygon points="${pts}" fill="rgba(15,118,110,0.20)" stroke="#0f766e" stroke-width="2"/>
    <text x="${cx}" y="17" text-anchor="middle" fill="var(--dim-point)" font-size="11.5" font-weight="700">${labels[0]}</text>
    <text x="${cx + R + 16}" y="${cy + 4}" text-anchor="middle" fill="var(--dim-line)" font-size="11.5" font-weight="700">${labels[1]}</text>
    <text x="${cx}" y="${cy + R + 17}" text-anchor="middle" fill="var(--dim-plane)" font-size="11.5" font-weight="700">${labels[2]}</text>
    <text x="${cx - R - 16}" y="${cy + 4}" text-anchor="middle" fill="var(--dim-cube)" font-size="11.5" font-weight="700">${labels[3]}</text>
  </svg>`;
}

/**
 * Format rich text with inline [R#] clickable citation buttons and bold key phrases.
 */
export function formatRichProse(rawText, citations = []) {
  let html = escHtml(rawText || "");
  // Convert inline [R1] or [R1, R2] markers into clickable badges
  html = html.replace(/\[(R\d+(?:\s*,\s*R\d+)*)\]/g, (_m, group) => {
    return group
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean)
      .map((id) => `<button type="button" class="zf-cite-btn" data-ref="${escHtml(id)}">[${escHtml(id)}]</button>`)
      .join("");
  });

  // Append explicit trailing citation chips if not already inline
  const extra = (citations || [])
    .filter((id) => !String(rawText || "").includes(`[${id}]`))
    .map((id) => `<button type="button" class="zf-cite-btn" data-ref="${escHtml(id)}">[${escHtml(id)}]</button>`)
    .join("");

  return extra ? `${html} ${extra}` : html;
}

export function buildStandaloneRichHtml(report, cssText) {
  const mindmap = renderMindMapSvg(report, { layout: "tree", collapsed: {}, zoom: 1 });
  const radar = renderRadarChartSvg(report?.plane?.spectrumChart?.bars || []);
  const topo = renderSystemTopologySvg(report);
  const { donutSvg, legendHtml } = renderSourceDonutSvg(report?.references || []);
  const refs = report?.references || [];

  const refBadges = (ids) =>
    (ids || [])
      .map((id) => `<a class="zf-cite-btn" href="#ref-${escHtml(id)}">[${escHtml(id)}]</a>`)
      .join("");

  const pointCards = (report?.point?.items || [])
    .map(
      (p) => `<article class="zf-analytic-card">
        <div class="zf-card-head"><span class="zf-card-id p">${escHtml(p.id)} · ${escHtml(p.tag)}</span><span class="zf-tag">${escHtml(p.epistemicType || "第一性原理")}</span></div>
        <h3 class="zf-card-title">${escHtml(p.title)}</h3>
        <p class="zf-card-lead">${escHtml(p.summary)}</p>
        <p class="zf-card-prose">${escHtml(p.deepDive)} ${refBadges(p.citations)}</p>
        ${p.anchorFormulaOrFact ? `<div class="zf-anchor-note">${escHtml(p.anchorFormulaOrFact)}</div>` : ""}
      </article>`
    )
    .join("");

  const timelineNodes = (report?.line?.timeline || [])
    .map(
      (t) => `<div class="zf-tl-node">
        <div class="zf-tl-era">${escHtml(t.eraOrYear)}</div>
        <div class="zf-tl-title">${escHtml(t.title)}</div>
        <p class="zf-card-prose">${escHtml(t.detail)}</p>
        <div style="font-size:12.5px;color:var(--ink-secondary);margin-top:4px">历史/产业拐点意义：${escHtml(t.significance)} ${refBadges(t.citations)}</div>
      </div>`
    )
    .join("");

  const lineCards = (report?.line?.threads || [])
    .map(
      (th) => `<article class="zf-analytic-card" style="margin-bottom:14px">
        <div class="zf-card-head"><span class="zf-card-id l">${escHtml(th.id)} · ${escHtml(th.lineType)}</span></div>
        <h3 class="zf-card-title">${escHtml(th.title)}</h3>
        ${
          (th.causalChain || []).length
            ? `<div class="zf-flow-steps">${th.causalChain
                .map((c) => `<span class="zf-flow-pill">${escHtml(c)}</span>`)
                .join('<span class="zf-flow-arrow">→</span>')}</div>`
            : ""
        }
        <p class="zf-card-prose">${escHtml(th.deepDive)} ${refBadges(th.citations)}</p>
      </article>`
    )
    .join("");

  const planeCards = (report?.plane?.facets || [])
    .map(
      (f) => `<article class="zf-analytic-card">
        <div class="zf-card-head"><span class="zf-card-id m">${escHtml(f.id)} · ${escHtml(f.shareOrWeight)}</span><span class="zf-tag">${escHtml(f.role)}</span></div>
        <h3 class="zf-card-title">${escHtml(f.title)}</h3>
        <p class="zf-card-prose">${escHtml(f.deepDive)} ${refBadges(f.citations)}</p>
        <div class="zf-split-box">
          <div><strong style="color:var(--state-ok)">优势与适用场景：</strong>${escHtml(f.pros)}</div>
          <div><strong style="color:var(--state-warn)">约束与边界成本：</strong>${escHtml(f.cons)}</div>
        </div>
      </article>`
    )
    .join("");

  const tbl = report?.plane?.comparisonTable;
  const tableHtml =
    tbl?.columns?.length && tbl?.rows?.length
      ? `<div class="zf-table-wrap"><table class="zf-table"><thead><tr>${tbl.columns
          .map((c) => `<th>${escHtml(c)}</th>`)
          .join("")}</tr></thead><tbody>${tbl.rows
          .map(
            (r) =>
              `<tr>${(Array.isArray(r) ? r : []).map((cell) => `<td>${escHtml(cell)}</td>`).join("")}</tr>`
          )
          .join("")}</tbody></table></div>`
      : "";

  const bars = report?.plane?.spectrumChart?.bars || [];
  const barsHtml = bars
    .map((b) => {
      const v = Math.min(100, Math.max(5, Number(b.value) || 65));
      return `<div>
        <div style="display:flex;justify-content:space-between;font-size:13px"><strong>${escHtml(b.label)}</strong><span style="color:var(--ink-muted)">${v} / 100 · ${escHtml(b.benchmark || "")}</span></div>
        <div class="zf-bar-track"><div class="zf-bar-fill" style="transform:scaleX(${(v / 100).toFixed(2)})"></div></div>
        <div style="font-size:12px;color:var(--ink-secondary)">${escHtml(b.note || "")}</div>
      </div>`;
    })
    .join("");

  const cubeLoops = (report?.cube?.systemLoops || [])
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
        <p class="zf-card-prose">${escHtml(s.deepDive)} ${refBadges(s.citations)}</p>
      </article>`
    )
    .join("");

  const roadmapHtml = (report?.cube?.actionBlueprint || [])
    .map(
      (b) => `<div class="zf-phase-card">
        <div class="zf-tag brand">${escHtml(b.phase)}</div>
        <h4 style="margin:4px 0;color:var(--ink-strong)">${escHtml(b.title)}</h4>
        <div style="font-size:13px;color:var(--ink-secondary)">目标：${escHtml(b.objective)}</div>
        <ul style="margin:6px 0;padding-left:18px;font-size:13px">${(b.actions || [])
          .map((a) => `<li>${escHtml(a)}</li>`)
          .join("")}</ul>
        <div class="zf-anchor-note">里程碑产出：${escHtml(b.deliverableOrMetric)}</div>
      </div>`
    )
    .join("");

  const refItems = refs
    .map(
      (r) => `<div class="zf-ref-item" id="ref-${escHtml(r.id)}">
        <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap">
          <strong>[${escHtml(r.id)}] <a href="${escHtml(r.url)}" target="_blank" rel="noopener noreferrer">${escHtml(r.title)} ↗</a></strong>
          <span class="zf-tag">${escHtml(r.verificationBadge || r.kind)}</span>
        </div>
        <div style="font-size:12px;color:var(--ink-muted);margin:4px 0">${escHtml(r.authors || "")} (${escHtml(r.year || "")}) · ${escHtml(r.venue || "")}${r.doi ? ` · DOI: ${escHtml(r.doi)}` : ""}</div>
        <div style="font-size:13px;color:var(--ink-secondary)">${escHtml(r.snippet || "")}</div>
      </div>`
    )
    .join("");

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>${escHtml(report.title)} — 知否 ZhiFou 四维全息研报</title>
<style>${cssText}</style>
</head>
<body>
  <header class="zf-header">
    <div class="zf-header-inner" style="max-width:1060px">
      <div class="zf-brand">
        <span class="zf-logo-mark">${getZhiFouLogoSvg(32)}</span>
        <div class="zf-brand-text">
          <div class="zf-brand-name">知否 <span class="zf-brand-en">ZhiFou Atlas</span></div>
          <div class="zf-brand-tagline">点 · 线 · 面 · 体 四维全息百科与可核验深度研报</div>
        </div>
      </div>
      <div class="zf-header-controls">
        <button class="zf-icon-btn" onclick="document.documentElement.dataset.theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'">切换深浅色</button>
        <button class="zf-primary-btn" onclick="window.print()">打印 / 导出 PDF</button>
      </div>
    </div>
  </header>
  <main style="max-width:1060px;margin:28px auto 72px;padding:0 20px">
    <article class="zf-dossier">
      <section class="zf-hero">
        <div class="zf-hero-meta">
          <span class="zf-tag brand">${escHtml(report.category || "深度研报")}</span>
          ${report.englishTerm ? `<span class="zf-tag">${escHtml(report.englishTerm)}</span>` : ""}
          <span class="zf-tag">${refs.length} 条可核验实证文献</span>
          <span class="zf-tag">模型：${escHtml(report.modelUsed || "ZhiFou Engine")}</span>
        </div>
        <h1 class="zf-hero-title">${escHtml(report.title)}</h1>
        <p class="zf-hero-sub">${escHtml(report.subtitle || "")}</p>
        ${
          report.oneLineEssence
            ? `<div class="zf-essence-callout"><div class="zf-essence-label">本质奇点 · One-Line Essence</div><div class="zf-essence-text">${escHtml(report.oneLineEssence)}</div></div>`
            : ""
        }
        <p class="zf-abstract">${escHtml(report.abstract || "")}</p>
      </section>
      <section class="zf-section">
        <div class="zf-diagram-frame">
          <div class="zf-diagram-toolbar"><span class="zf-diagram-title">全息四维思维导图 · Panoramic Mind Map</span></div>
          <div class="zf-mindmap-viewport">${mindmap}</div>
        </div>
      </section>
      <section class="zf-section" id="sec-point">
        <div class="zf-sec-kicker p">一、点 · POINT</div>
        <h2 class="zf-sec-title">原点定义、原子事实与第一性原理</h2>
        <div class="zf-thesis-banner">${escHtml(report?.point?.thesis || "")}</div>
        <div class="zf-cards-2col">${pointCards}</div>
      </section>
      <section class="zf-section" id="sec-line">
        <div class="zf-sec-kicker l">二、线 · LINE</div>
        <h2 class="zf-sec-title">历史演进脉络与因果传导链</h2>
        <div class="zf-thesis-banner">${escHtml(report?.line?.thesis || "")}</div>
        <div class="zf-timeline">${timelineNodes}</div>
        ${lineCards}
      </section>
      <section class="zf-section" id="sec-plane">
        <div class="zf-sec-kicker m">三、面 · PLANE</div>
        <h2 class="zf-sec-title">全景结构版图、横向对标矩阵与多维雷达图</h2>
        <div class="zf-thesis-banner">${escHtml(report?.plane?.thesis || "")}</div>
        <div class="zf-cards-2col">${planeCards}</div>
        ${tableHtml}
        ${
          bars.length
            ? `<div class="zf-diagram-frame"><div class="zf-diagram-toolbar"><span class="zf-diagram-title">${escHtml(report?.plane?.spectrumChart?.title || "多维结构量化谱系与雷达图")}</span></div><div class="zf-radar-grid"><div>${radar}</div><div class="zf-bar-list">${barsHtml}</div></div></div>`
            : ""
        }
      </section>
      <section class="zf-section" id="sec-cube">
        <div class="zf-sec-kicker s">四、体 · CUBE</div>
        <h2 class="zf-sec-title">立体耦合拓扑、系统反馈飞轮与分阶段行动蓝图</h2>
        <div class="zf-thesis-banner">${escHtml(report?.cube?.thesis || "")}</div>
        ${topo ? `<div class="zf-diagram-frame"><div class="zf-diagram-toolbar"><span class="zf-diagram-title">系统立体耦合拓扑网络</span></div>${topo}</div>` : ""}
        <div class="zf-cards-2col">${cubeLoops}</div>
        <div class="zf-roadmap-grid">${roadmapHtml}</div>
      </section>
      <section class="zf-section" id="sec-refs">
        <h2 class="zf-sec-title" style="margin-bottom:16px">五、可核验实证信源与文献构成 (${refs.length})</h2>
        <div class="zf-diagram-frame">
          <div class="zf-refs-summary-grid"><div>${donutSvg}</div><div>${legendHtml}</div></div>
        </div>
        <div class="zf-ref-list">${refItems}</div>
      </section>
    </article>
  </main>
</body>
</html>`;
}
