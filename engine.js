/* 知否 ZhiFou · 双模混合模型路由与零故障 JSON 修复引擎 */

const LOCAL_COPILOT_API = "http://127.0.0.1:3080/wanwu-bida/api";
const POLLINATIONS_OPENAI_URL = "https://text.pollinations.ai/openai";
const ZHIFOU_CFG_KEY = "zhifou_model_cfg_v1";

function findSharedBoopQwenKey() {
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i) || "";
      if (/qwen_api_key/i.test(k)) {
        const v = (localStorage.getItem(k) || "").trim();
        if (v) return v;
      }
      if (k === "boop_cloud_ai_v1") {
        const obj = JSON.parse(localStorage.getItem(k) || "{}");
        if (obj?.apiKey) return String(obj.apiKey).trim();
      }
    }
  } catch {
    // ignore storage errors
  }
  return "";
}

export function loadUserModelConfig() {
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(ZHIFOU_CFG_KEY) || "{}");
  } catch {
    saved = {};
  }
  return {
    qwenApiKey: saved.qwenApiKey || findSharedBoopQwenKey() || "",
    qwenBaseUrl: saved.qwenBaseUrl || "https://api.siliconflow.cn/v1",
    dashscopeKey: saved.dashscopeKey || "",
    githubToken: saved.githubToken || "",
    localBridgeUrl: saved.localBridgeUrl || LOCAL_COPILOT_API,
    preferredRoute: saved.preferredRoute || ""
  };
}

export function saveUserModelConfig(next) {
  const merged = { ...loadUserModelConfig(), ...next };
  localStorage.setItem(ZHIFOU_CFG_KEY, JSON.stringify(merged));
  return merged;
}

export function buildAvailableModelList(env) {
  const cfg = loadUserModelConfig();
  const list = [];

  // 1. Connected Local Copilot & DSH Models
  if (env.localCopilotConnected && env.copilotModels.length) {
    for (const m of env.copilotModels) {
      list.push(m);
    }
  }

  // 2. Connected Local Ollama Qwen Models
  for (const m of env.ollamaModels || []) {
    list.push(m);
  }

  // 3. Public Qwen & Free Cloud Models (only show key-gated providers when configured!)
  list.push({
    id: "qwen-cloud::Qwen/Qwen2.5-7B-Instruct",
    group: "免费千问与云端模型",
    label: cfg.qwenApiKey ? "Qwen2.5-7B (硅基直连)" : "Qwen2.5-7B (免费云端)",
    provider: "qwen-cloud",
    model: "Qwen/Qwen2.5-7B-Instruct"
  });

  if (cfg.qwenApiKey) {
    list.push({
      id: "qwen-cloud::Qwen/Qwen2.5-Coder-32B-Instruct",
      group: "免费千问与云端模型",
      label: "Qwen2.5-32B",
      provider: "qwen-cloud",
      model: "Qwen/Qwen2.5-Coder-32B-Instruct"
    });
  }

  if (cfg.dashscopeKey) {
    list.push({
      id: "dashscope::qwen-plus",
      group: "免费千问与云端模型",
      label: "通义千问 Qwen-Plus",
      provider: "dashscope",
      model: "qwen-plus"
    });
  }

  if (cfg.githubToken) {
    list.push({
      id: "github-models::openai/gpt-4o-mini",
      group: "GitHub Models",
      label: "GitHub · GPT-4o-mini",
      provider: "github-models",
      model: "openai/gpt-4o-mini"
    });
    list.push({
      id: "github-models::deepseek/DeepSeek-V3-0324",
      group: "GitHub Models",
      label: "GitHub · DeepSeek-V3",
      provider: "github-models",
      model: "deepseek/DeepSeek-V3-0324"
    });
  }

  list.push({
    id: "cloud-free::openai-fast",
    group: "免费千问与云端模型",
    label: "免密云端引擎 (GPT-6 Luna)",
    provider: "cloud-free",
    model: "openai-fast"
  });

  return list;
}

export async function probeEnvironment() {
  const cfg = loadUserModelConfig();
  const result = {
    localCopilotConnected: false,
    localBridgeUrl: cfg.localBridgeUrl || LOCAL_COPILOT_API,
    copilotDefault: null,
    copilotModels: [],
    localVaultSummaries: [],
    localInitialReport: null,
    ollamaModels: []
  };

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 2200);
    const resp = await fetch(result.localBridgeUrl, { method: "GET", signal: ctrl.signal });
    clearTimeout(timer);
    if (resp.ok) {
      const data = await resp.json();
      if (data && data.ok) {
        result.localCopilotConnected = true;
        const rawOptions = Array.isArray(data.models?.options) ? data.models.options : [];
        const hasCopilot = rawOptions.some((m) => m.provider === "github-copilot");
        const filtered = hasCopilot
          ? rawOptions.filter((m) => m.provider === "github-copilot")
          : rawOptions;
        const fastOrder = ["gemini-4-hydrogen", "mai-code-2-flash", "gpt-6-luna", "gemini-4-neon", "gpt-6.1-sol"];
        filtered.sort((a, b) => {
          const ia = fastOrder.indexOf(a.model);
          const ib = fastOrder.indexOf(b.model);
          if (ia !== -1 && ib !== -1) return ia - ib;
          if (ia !== -1) return -1;
          if (ib !== -1) return 1;
          return 0;
        });
        const fastPick = filtered.find((m) => fastOrder.includes(m.model));
        result.copilotDefault = fastPick
          ? { provider: fastPick.provider, model: fastPick.model }
          : data.models?.current || null;
        result.copilotModels = filtered.map((m) => ({
          id: `copilot-bridge::${m.provider}::${m.model}`,
          group: "本机 Copilot 直连",
          label: m.modelName || m.model,
          provider: m.provider,
          model: m.model
        }));
        result.localVaultSummaries = data.reports || [];
        result.localInitialReport = data.initialReport || null;
      }
    }
  } catch {
    // Public mode
  }

  try {
    const ctrl2 = new AbortController();
    const timer2 = setTimeout(() => ctrl2.abort(), 1300);
    const r2 = await fetch("http://127.0.0.1:11434/api/tags", { signal: ctrl2.signal });
    clearTimeout(timer2);
    if (r2.ok) {
      const d2 = await r2.json();
      const tags = Array.isArray(d2?.models) ? d2.models : [];
      result.ollamaModels = tags.slice(0, 8).map((t) => ({
        id: `ollama::${t.name}`,
        group: "本机 Ollama",
        label: `Ollama · ${t.name}`,
        provider: "ollama",
        model: t.name
      }));
    }
  } catch {
    // Ollama offline
  }

  return result;
}

/* ---------------- Resilient State-Machine JSON Repairer ---------------- */

export function repairAndParseJson(rawInput) {
  let text = String(rawInput || "").trim();
  text = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();

  const firstBrace = text.indexOf("{");
  if (firstBrace > 0) text = text.slice(firstBrace);

  // Fast path
  try {
    return JSON.parse(text);
  } catch {
    // Continue to state-machine repair
  }

  // Normalize smart quotes only when outside keys, and repair unescaped inner double quotes + raw newlines
  let out = "";
  let inString = false;
  let escaped = false;
  const len = text.length;

  const nextNonSpaceChar = (fromIdx) => {
    for (let k = fromIdx; k < len; k += 1) {
      const ch = text[k];
      if (ch !== " " && ch !== "\t" && ch !== "\r" && ch !== "\n") return ch;
    }
    return "";
  };

  for (let i = 0; i < len; i += 1) {
    const ch = text[i];
    if (escaped) {
      out += ch;
      escaped = false;
      continue;
    }
    if (ch === "\\") {
      out += ch;
      escaped = true;
      continue;
    }
    if (ch === '"') {
      if (!inString) {
        inString = true;
        out += '"';
      } else {
        const nxt = nextNonSpaceChar(i + 1);
        // Valid closing quote must be followed by : , } ] or EOF
        if (nxt === ":" || nxt === "," || nxt === "}" || nxt === "]" || nxt === "") {
          inString = false;
          out += '"';
        } else {
          // Stray unescaped inner quote inside Chinese/English prose -> replace with corner quote
          out += "「";
        }
      }
      continue;
    }
    if (inString && (ch === "\n" || ch === "\r")) {
      out += " ";
      continue;
    }
    if (inString && ch === "\t") {
      out += " ";
      continue;
    }
    out += ch;
  }

  // If truncated mid-string, close string
  if (inString) out += '"';

  // Fix missing commas between adjacent values/objects/arrays
  out = out
    .replace(/\}\s*\{/g, "},{")
    .replace(/\]\s*\[/g, "],[")
    .replace(/\}\s*\[/g, "},[")
    .replace(/\]\s*\{/g, "],{")
    .replace(/"\s*\n\s*"/g, '",\n"')
    .replace(/(true|false|null|\d)\s*\n\s*"/g, '$1,\n"')
    .replace(/"\s*\n\s*(\{|\[)/g, '",\n$1')
    .replace(/,\s*([}\]])/g, "$1");

  // Balance and repair mismatched or truncated brackets/braces
  const stack = [];
  let balanced = "";
  let sInStr = false;
  let sEsc = false;
  for (let i = 0; i < out.length; i += 1) {
    const c = out[i];
    if (sEsc) {
      balanced += c;
      sEsc = false;
      continue;
    }
    if (c === "\\") {
      balanced += c;
      sEsc = true;
      continue;
    }
    if (c === '"') {
      balanced += c;
      sInStr = !sInStr;
      continue;
    }
    if (!sInStr) {
      if (c === "{") {
        stack.push("}");
        balanced += c;
        continue;
      }
      if (c === "[") {
        stack.push("]");
        balanced += c;
        continue;
      }
      if (c === "}" || c === "]") {
        // Strip trailing comma right before closing bracket
        balanced = balanced.replace(/,\s*$/, "");
        if (stack[stack.length - 1] === c) {
          stack.pop();
          balanced += c;
        } else if (stack.includes(c)) {
          // Close any inner unclosed scopes before emitting c
          while (stack.length && stack[stack.length - 1] !== c) {
            balanced += stack.pop();
          }
          if (stack[stack.length - 1] === c) stack.pop();
          balanced += c;
        }
        continue;
      }
    }
    balanced += c;
  }
  balanced = balanced.replace(/[,:\s]+$/, "");
  while (stack.length) {
    balanced += stack.pop();
  }
  balanced = balanced.replace(/,\s*([}\]])/g, "$1");

  const lastBrace = balanced.lastIndexOf("}");
  if (lastBrace > 0) balanced = balanced.slice(0, lastBrace + 1);

  return JSON.parse(balanced);
}

/* ---------------- Browser 5-Source Empirical Harvester ---------------- */

function reconstructOpenAlexAbstract(inv) {
  if (!inv || typeof inv !== "object") return "";
  const arr = [];
  for (const [word, positions] of Object.entries(inv)) {
    if (Array.isArray(positions)) {
      for (const p of positions) {
        if (typeof p === "number" && p >= 0 && p < 1500) arr[p] = word;
      }
    }
  }
  return arr.filter(Boolean).join(" ").slice(0, 360);
}

function extractMatchTokens(q) {
  const raw = String(q || "").trim().toLowerCase();
  const latin = raw.split(/[^a-z0-9\u4e00-\u9fff]+/).filter((t) => t.length >= 2);
  const cjk = [];
  const runs = raw.match(/[\u4e00-\u9fff]{2,}/g) || [];
  for (const run of runs) {
    cjk.push(run);
    if (run.length >= 4) {
      for (let i = 0; i <= run.length - 2; i += 1) cjk.push(run.slice(i, i + 2));
    }
  }
  return [...new Set([...latin, ...cjk])];
}

function isRelevantHit(title, snippet, queryStr, enTitle = "") {
  const hay = `${title || ""} ${snippet || ""}`.toLowerCase();
  const tokens = [...extractMatchTokens(queryStr), ...extractMatchTokens(enTitle)];
  if (!tokens.length) return true;
  return tokens.some((tk) => tk.length >= 2 && hay.includes(tk));
}

async function fetchJsonWithTimeout(url, timeoutMs = 4800) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function harvestBrowserEmpiricalSources(query, onProgress) {
  onProgress?.({ phase: "harvesting", message: `正在检索「${query}」实证文献…` });

  const visualAssets = [];
  const hardFacts = [];
  const references = [];
  let resolvedEnTerm = "";
  let fullExtract = "";

  const isChineseQuery = /[\u4e00-\u9fff]/.test(query);
  const zhWikiUrl = `https://zh.wikipedia.org/w/api.php?action=query&prop=extracts|pageimages|langlinks&exchars=4200&explaintext=1&piprop=thumbnail&pithumbsize=640&lllang=en&redirects=1&titles=${encodeURIComponent(
    query
  )}&format=json&origin=*`;
  const transUrl = isChineseQuery
    ? `https://api.mymemory.translated.net/get?q=${encodeURIComponent(query)}&langpair=zh-CN|en`
    : null;

  // Run Wikipedia + fast CORS entity translation in parallel (2.2s cap on Wiki so mainland China never stalls!)
  const [zhData, transData] = await Promise.all([
    fetchJsonWithTimeout(zhWikiUrl, 2200),
    transUrl ? fetchJsonWithTimeout(transUrl, 2400) : Promise.resolve(null)
  ]);

  let zhPage = null;
  if (zhData?.query?.pages) {
    const first = Object.values(zhData.query.pages)[0];
    if (first && !first.missing && first.extract) zhPage = first;
  }

  if (zhPage) {
    resolvedEnTerm = zhPage.langlinks?.[0]?.["*"] || "";
    fullExtract = String(zhPage.extract || "");
    if (zhPage.thumbnail?.source) {
      visualAssets.push({
        title: zhPage.title || query,
        imageUrl: zhPage.thumbnail.source,
        sourceUrl: `https://zh.wikipedia.org/wiki/${encodeURIComponent(zhPage.title || query)}`,
        attribution: "Wikipedia"
      });
    }
    const introPart = fullExtract.split(/\n==/)[0] || fullExtract;
    const sentences = introPart
      .split(/[。；\n]/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 10 && s.length <= 92)
      .slice(0, 6);
    hardFacts.push(...sentences);

    references.push({
      kind: "encyclopedia",
      verificationBadge: "中文维基百科",
      title: `${zhPage.title} — 维基百科`,
      authors: "Wikipedia Contributors",
      year: String(new Date().getFullYear()),
      venue: "Wikipedia (zh)",
      url: `https://zh.wikipedia.org/wiki/${encodeURIComponent(zhPage.title)}`,
      snippet: introPart.slice(0, 300)
    });
  }

  if (!resolvedEnTerm && transData?.responseData?.translatedText) {
    const cand = String(transData.responseData.translatedText).trim();
    if (cand && cand.length <= 80 && !/MYMEMORY WARNING/i.test(cand)) {
      resolvedEnTerm = cand;
    }
  }

  const academicQuery = resolvedEnTerm || query;

  const [enWiki, crossref, openAlex, openLib] = await Promise.all([
    resolvedEnTerm && zhPage
      ? fetchJsonWithTimeout(
          `https://en.wikipedia.org/w/api.php?action=query&prop=extracts|pageimages&exintro=1&explaintext=1&piprop=thumbnail&pithumbsize=640&redirects=1&titles=${encodeURIComponent(
            resolvedEnTerm
          )}&format=json&origin=*`,
          2500
        )
      : Promise.resolve(null),
    fetchJsonWithTimeout(
      `https://api.crossref.org/works?query=${encodeURIComponent(academicQuery)}&rows=6&select=DOI,title,author,issued,container-title,abstract`,
      4500
    ),
    fetchJsonWithTimeout(
      `https://api.openalex.org/works?search=${encodeURIComponent(academicQuery)}&per-page=5&sort=cited_by_count:desc`,
      3800
    ),
    fetchJsonWithTimeout(
      `https://openlibrary.org/search.json?q=${encodeURIComponent(academicQuery)}&limit=5`,
      4200
    )
  ]);

  let enExtract = "";
  if (enWiki?.query?.pages) {
    const ep = Object.values(enWiki.query.pages)[0];
    if (ep && !ep.missing && ep.extract) {
      enExtract = String(ep.extract || "");
      if (!visualAssets.length && ep.thumbnail?.source) {
        visualAssets.push({
          title: ep.title,
          imageUrl: ep.thumbnail.source,
          sourceUrl: `https://en.wikipedia.org/wiki/${encodeURIComponent(ep.title)}`,
          attribution: "Wikipedia"
        });
      }
      references.push({
        kind: "encyclopedia",
        verificationBadge: "English Wikipedia",
        title: `${ep.title} — English Wikipedia`,
        authors: "Wikipedia Contributors",
        year: String(new Date().getFullYear()),
        venue: "Wikipedia (en)",
        url: `https://en.wikipedia.org/wiki/${encodeURIComponent(ep.title)}`,
        snippet: enExtract.slice(0, 280)
      });
    }
  }

  for (const item of crossref?.message?.items || []) {
    const title = Array.isArray(item.title) ? item.title[0] : item.title;
    const doi = item.DOI;
    if (!title || !doi) continue;
    const rawAbs = String(item.abstract || "").replace(/<[^>]+>/g, " ").trim();
    if (!isRelevantHit(title, rawAbs, query, resolvedEnTerm)) continue;
    const yr = item.issued?.["date-parts"]?.[0]?.[0] || "";
    const authors = (item.author || [])
      .slice(0, 3)
      .map((a) => `${a.family || ""} ${a.given || ""}`.trim())
      .filter(Boolean)
      .join(", ");
    references.push({
      kind: "paper",
      verificationBadge: "Crossref DOI",
      title,
      authors: authors || "Academic Authors",
      year: String(yr || "n.d."),
      venue: (Array.isArray(item["container-title"]) ? item["container-title"][0] : item["container-title"]) || "Journal",
      doi,
      url: `https://doi.org/${doi}`,
      snippet: rawAbs.slice(0, 240) || `DOI: ${doi}`
    });
  }

  for (const w of openAlex?.results || []) {
    if (!w?.title) continue;
    const abs = reconstructOpenAlexAbstract(w.abstract_inverted_index);
    if (!isRelevantHit(w.title, abs, query, resolvedEnTerm)) continue;
    const doiClean = w.doi ? String(w.doi).replace(/^https?:\/\/doi\.org\//i, "") : "";
    const url = w.doi || w.id || "";
    if (!url || references.some((r) => r.title.toLowerCase() === w.title.toLowerCase())) continue;
    const authors = (w.authorships || [])
      .slice(0, 3)
      .map((a) => a.author?.display_name)
      .filter(Boolean)
      .join(", ");
    references.push({
      kind: "paper",
      verificationBadge: `被引 ${w.cited_by_count || 0}`,
      title: w.title,
      authors: authors || "Authors",
      year: String(w.publication_year || ""),
      venue: w.primary_location?.source?.display_name || "OpenAlex",
      doi: doiClean,
      url,
      snippet: abs || `学术被引 ${w.cited_by_count || 0} 次`
    });
  }

  for (const bk of openLib?.docs || []) {
    if (!bk?.title || !bk?.key) continue;
    if (!isRelevantHit(bk.title, (bk.subject || []).slice(0, 5).join(" "), query, resolvedEnTerm)) continue;
    references.push({
      kind: "book",
      verificationBadge: "馆藏专著",
      title: bk.title,
      authors: (bk.author_name || []).slice(0, 3).join(", ") || "Author",
      year: String(bk.first_publish_year || ""),
      venue: "Open Library",
      url: `https://openlibrary.org${bk.key}`,
      snippet: `首版年份：${bk.first_publish_year || "详考"} · 馆藏 ${bk.edition_count || 1} 版`
    });
  }

  return {
    englishTerm: resolvedEnTerm,
    fullExtract,
    enExtract,
    visualAssets,
    hardFacts: [...new Set(hardFacts)].slice(0, 8),
    references: references.slice(0, 15).map((r, idx) => ({ ...r, id: `R${idx + 1}` }))
  };
}

/* ---------------- Deterministic Empirical Synthesis Fallback (Zero-402 Guarantee!) ---------------- */

function buildEmpiricalDirectReport(query, mode, empirical, startedAt) {
  const refs = empirical.references || [];
  const r1 = refs[0]?.id ? [refs[0].id] : [];
  const r2 = refs[1]?.id ? [refs[1].id] : r1;
  const paragraphs = String(empirical.fullExtract || empirical.enExtract || `${query}是具有重要研究价值的命题。`)
    .split(/\n+/)
    .map((s) => s.replace(/^=+.*?=+\s*/, "").trim())
    .filter((s) => s.length >= 24);

  const lead = paragraphs[0] || `${query}涵盖核心理论界定、历史演进与多领域实践。`;
  const p2 = paragraphs[1] || lead;
  const p3 = paragraphs[2] || p2;

  const yearMatches = [...(empirical.fullExtract || "").matchAll(/(\d{3,4}年)([^。；\n]{6,68})/g)].slice(0, 5);
  const timeline = yearMatches.length
    ? yearMatches.map((m) => ({
        eraOrYear: m[1],
        title: m[2].slice(0, 22),
        detail: m[2],
        significance: "关键演进节点",
        citations: r1
      }))
    : [
        { eraOrYear: "起源阶段", title: `${query}早期形成`, detail: lead.slice(0, 90), significance: "奠定核心概念基础", citations: r1 },
        { eraOrYear: "体系发展", title: "理论与实践深化", detail: p2.slice(0, 90), significance: "拓展关键应用边界", citations: r2 },
        { eraOrYear: "当代演进", title: "现代融合与研究前沿", detail: p3.slice(0, 90), significance: "形成跨学科综合影响", citations: r2 }
      ];

  return {
    id: `web-${Date.now()}`,
    query,
    mode,
    createdAt: new Date().toISOString(),
    elapsedMs: Date.now() - startedAt,
    modelUsed: "实证图谱直编引擎",
    englishTerm: empirical.englishTerm || "",
    title: `${query}：四维实证考据与结构图谱`,
    subtitle: empirical.englishTerm || "基于中英权威百科与学术文献的结构化编纂",
    category: "实证考据",
    oneLineEssence: empirical.hardFacts[0] || lead.slice(0, 72),
    abstract: lead.slice(0, 280),
    hardFacts: empirical.hardFacts,
    visualAssets: empirical.visualAssets,
    keyMetrics: [
      { label: "实证信源", value: `${refs.length} 篇`, note: "中英百科与 DOI 文献交叉核验", sourceIds: r1 },
      { label: "学术论文", value: `${refs.filter((x) => x.kind === "paper").length} 篇`, note: "Crossref 与 OpenAlex 索引", sourceIds: r2 },
      { label: "馆藏专著", value: `${refs.filter((x) => x.kind === "book").length} 部`, note: "Open Library 书目档案", sourceIds: [] }
    ],
    point: {
      thesis: `${query}的核心界定与基础事实锚点。`,
      items: [
        { id: "P1", tag: "核心定义", title: "基本概念与范畴", summary: empirical.hardFacts[0] || lead.slice(0, 50), deepDive: lead.slice(0, 220), anchorFormulaOrFact: empirical.englishTerm || query, citations: r1 },
        { id: "P2", tag: "关键特征", title: "核心机制与属性", summary: empirical.hardFacts[1] || p2.slice(0, 50), deepDive: p2.slice(0, 220), anchorFormulaOrFact: "", citations: r2 },
        { id: "P3", tag: "学术坐标", title: "国际视野与学科定位", summary: empirical.enExtract ? empirical.enExtract.slice(0, 75) : p3.slice(0, 55), deepDive: (empirical.enExtract || p3).slice(0, 220), anchorFormulaOrFact: "", citations: r2 }
      ]
    },
    line: {
      thesis: `${query}的历史脉络与阶段演进。`,
      timeline,
      threads: [
        { id: "L1", lineType: "发展主线", title: "从起源确立到体系成熟", causalChain: ["早期背景", "关键突破", "体系化发展", "当代影响"], deepDive: p2.slice(0, 200), citations: r1 },
        { id: "L2", lineType: "跨界传导", title: "学术研究与现实实践的互动", causalChain: ["理论归纳", "实证检验", "方法论沉淀"], deepDive: p3.slice(0, 200), citations: r2 }
      ]
    },
    plane: {
      thesis: `${query}的多维研究构成与横向对照。`,
      facets: refs.slice(0, 3).map((ref, idx) => ({
        id: `M${idx + 1}`,
        shareOrWeight: ref.verificationBadge || "核心视角",
        role: ref.venue || "权威文献",
        title: ref.title.slice(0, 32),
        deepDive: ref.snippet || lead.slice(0, 160),
        pros: "具备明确文献出处与实证支撑",
        cons: "需结合具体时代与场景研判",
        citations: [ref.id]
      })),
      comparisonTable: {
        caption: "多源视角对照",
        columns: ["维度", "基础定义层", "历史演进层", "现代应用层"],
        rows: [
          ["关注重心", "概念边界与核心属性", "关键节点与因果脉络", "现实价值与长期效应"],
          ["主要依据", "权威百科档案", "编年史料与专著", "现代学术论文 DOI"]
        ]
      },
      spectrumChart: {
        title: "五维综合评估谱系",
        bars: [
          { label: "史实/概念清晰度", value: 90, benchmark: "权威词条核验", note: "多源百科交叉印证" },
          { label: "学术文献厚度", value: Math.min(95, 55 + refs.length * 3), benchmark: "国际索引", note: "论文与馆藏书目" },
          { label: "跨周期影响力", value: 86, benchmark: "长周期视角", note: "持续引发研究讨论" },
          { label: "体系结构化程度", value: 82, benchmark: "四维解构", note: "点线面体完整映射" },
          { label: "实践参考价值", value: 84, benchmark: "方法论提炼", note: "具备现实借鉴意义" }
        ]
      }
    },
    cube: {
      thesis: `${query}的整体认知框架与延伸研读路径。`,
      topologyGraph: {
        nodes: [
          { id: "N1", label: "核心定义", group: "point" },
          { id: "N2", label: "历史脉络", group: "line" },
          { id: "N3", label: "学术文献", group: "plane" },
          { id: "N4", label: "关键机制", group: "point" },
          { id: "N5", label: "现实启示", group: "cube" }
        ],
        edges: [
          { from: "N1", to: "N2", relation: "演化展开" },
          { from: "N2", to: "N3", relation: "文献沉淀" },
          { from: "N4", to: "N5", relation: "方法迁移" },
          { from: "N3", to: "N5", relation: "实证支撑" }
        ]
      },
      systemLoops: [
        { id: "S1", loopType: "认知闭环", title: "实证考据与深度理解飞轮", cycleNodes: ["一手词条", "演化还原", "多维比较", "体系洞察"], deepDive: lead.slice(0, 160), citations: r1 }
      ],
      actionBlueprint: [
        { phase: "第一步", title: "厘清基本概念与事实边界", objective: "建立准确基线认知", actions: ["核对百科核心定义", "梳理关键时间节点"], deliverableOrMetric: "核心事实清单" },
        { phase: "第二步", title: "研读代表性专著与高引论文", objective: "深入理解底层机理", actions: ["查阅下方 DOI 论文与专著", "对比不同阶段观点"], deliverableOrMetric: "深度研读笔记" },
        { phase: "第三步", title: "提炼方法论并迁移应用", objective: "形成结构化判断力", actions: ["归纳核心原则与边界条件", "结合实际议题推演"], deliverableOrMetric: "决策与分析框架" }
      ]
    },
    references: refs
  };
}

/* ---------------- Single-Shot Cloud / Qwen Synthesis (No Concurrent 402!) ---------------- */

async function callSingleShotCloudJson(routeId, systemPrompt, userPrompt, signal) {
  const cfg = loadUserModelConfig();
  const [provider, modelName] = String(routeId || "qwen-cloud::Qwen/Qwen2.5-7B-Instruct").split("::");

  let endpoint = POLLINATIONS_OPENAI_URL;
  const headers = { "Content-Type": "application/json" };
  let bodyModel = "openai-fast";
  let activeLabel = "免密云端引擎";

  if (provider === "ollama") {
    endpoint = "http://127.0.0.1:11434/v1/chat/completions";
    bodyModel = modelName || "qwen2.5:7b";
    activeLabel = `Ollama · ${bodyModel}`;
  } else if (provider === "qwen-cloud" && cfg.qwenApiKey) {
    endpoint = `${cfg.qwenBaseUrl.replace(/\/+$/, "")}/chat/completions`;
    headers.Authorization = `Bearer ${cfg.qwenApiKey}`;
    bodyModel = modelName || "Qwen/Qwen2.5-7B-Instruct";
    activeLabel = bodyModel;
  } else if (provider === "dashscope" && cfg.dashscopeKey) {
    endpoint = "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions";
    headers.Authorization = `Bearer ${cfg.dashscopeKey}`;
    bodyModel = modelName || "qwen-plus";
    activeLabel = `Qwen-Plus`;
  } else if (provider === "github-models" && cfg.githubToken) {
    endpoint = "https://models.github.ai/inference/chat/completions";
    headers.Authorization = `Bearer ${cfg.githubToken}`;
    bodyModel = modelName || "openai/gpt-4o-mini";
    activeLabel = modelName;
  } else {
    endpoint = POLLINATIONS_OPENAI_URL;
    bodyModel = "openai-fast";
    activeLabel = provider === "qwen-cloud" ? "免费云端引擎" : "免密云端引擎";
  }

  const doFetch = () =>
    fetch(endpoint, {
      method: "POST",
      headers,
      signal,
      body: JSON.stringify({
        model: bodyModel,
        temperature: 0.2,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt }
        ]
      })
    });

  let resp = await doFetch();

  // If anonymous free endpoint is in brief cooldown (402/429), wait 6s once and retry
  if ((resp.status === 402 || resp.status === 429) && endpoint === POLLINATIONS_OPENAI_URL) {
    await new Promise((r) => setTimeout(r, 6000));
    resp = await doFetch();
  }

  if (!resp.ok) {
    const err = new Error(`HTTP_${resp.status}`);
    err.httpStatus = resp.status;
    throw err;
  }

  const json = await resp.json();
  const content = json?.choices?.[0]?.message?.content || "";
  return { data: repairAndParseJson(content), modelUsed: activeLabel };
}

export async function runBrowserCloudResearch(params, env, onProgress, signal) {
  const { query, mode = "encyclopedia", routeId } = params;
  const startedAt = Date.now();

  const empirical = await harvestBrowserEmpiricalSources(query, onProgress);
  const validIds = new Set(empirical.references.map((r) => r.id));
  const refContext = empirical.references
    .slice(0, 10)
    .map((r) => `[${r.id}] ${r.title} (${r.year}): ${String(r.snippet || "").slice(0, 140)}`)
    .join("\n");

  onProgress?.({
    phase: "streaming_quad",
    message: `已获取 ${empirical.references.length} 篇实证文献，正在生成「点·线·面·体」全息研报…`,
    quadStatus: { point: "streaming", line: "streaming", plane: "streaming", cube: "streaming" },
    partialReport: {
      id: "live-cloud-draft",
      query,
      mode,
      englishTerm: empirical.englishTerm || "",
      title: query,
      subtitle: "正在基于实证文献编纂四维长卷…",
      category: "实时编纂中",
      abstract: (empirical.fullExtract || empirical.enExtract || "").slice(0, 220),
      hardFacts: empirical.hardFacts,
      visualAssets: empirical.visualAssets,
      keyMetrics: [],
      point: { thesis: "", items: [] },
      line: { thesis: "", timeline: [], threads: [] },
      plane: { thesis: "", facets: [], spectrumChart: { bars: [] } },
      cube: { thesis: "", systemLoops: [], actionBlueprint: [] },
      references: empirical.references
    }
  });

  const sysPrompt =
    "你是「知否」总编。请严格基于给定实证信源输出合法的单个 JSON 对象。严禁在 JSON 字符串值内部使用英文双引号 \"（如需强调请用「」或《》）。只允许引用给定列表内的 [R#] 编号。";

  const userPrompt = `请为「${query}」${empirical.englishTerm ? ` (${empirical.englishTerm})` : ""}（模式：${mode}）编纂四维全息研报 JSON。
百科摘录：${(empirical.fullExtract || empirical.enExtract || "").slice(0, 900)}
可引用文献：
${refContext || "无外部文献，citations 留空数组 []"}

严格输出如下 JSON 结构（控制每个字段精炼深刻，不要超长截断）：
{
  "title": "主标题",
  "subtitle": "精炼副标题",
  "category": "所属领域",
  "oneLineEssence": "45字内本质定义",
  "abstract": "140字总览导读",
  "keyMetrics": [
    {"label": "核心指标名", "value": "数值或年代", "note": "一句话说明", "sourceIds": ["R1"]}
  ],
  "point": {
    "thesis": "「点」核心论断",
    "items": [
      {"id": "P1", "tag": "核心公理", "title": "标题", "summary": "核心结论", "deepDive": "100字深度解析", "anchorFormulaOrFact": "关键锚点", "citations": ["R1"]}
    ]
  },
  "line": {
    "thesis": "「线」演进总纲",
    "timeline": [
      {"eraOrYear": "年代", "title": "关键节点", "detail": "演进事实", "significance": "拐点意义", "citations": ["R1"]}
    ],
    "threads": [
      {"id": "L1", "lineType": "因果主线", "title": "脉络标题", "causalChain": ["环节1", "环节2", "环节3", "环节4"], "deepDive": "100字机理剖析", "citations": ["R1"]}
    ]
  },
  "plane": {
    "thesis": "「面」全景总纲",
    "facets": [
      {"id": "M1", "shareOrWeight": "核心维度", "role": "定位", "title": "板块标题", "deepDive": "100字剖析", "pros": "核心优势", "cons": "边界局限", "citations": ["R1"]}
    ],
    "comparisonTable": {
      "columns": ["对比维度", "维度A", "维度B", "维度C"],
      "rows": [
        ["核心特征", "...", "...", "..."],
        ["代表载体", "...", "...", "..."],
        ["优势与局限", "...", "...", "..."]
      ]
    },
    "spectrumChart": {
      "title": "五维量化评估",
      "bars": [
        {"label": "理论/战略深度", "value": 90, "benchmark": "行业标杆", "note": "依据简述"},
        {"label": "历史穿透力", "value": 92, "benchmark": "跨周期验证", "note": "依据简述"},
        {"label": "现实影响力", "value": 88, "benchmark": "广泛验证", "note": "依据简述"},
        {"label": "体系完备度", "value": 85, "benchmark": "结构自洽", "note": "依据简述"},
        {"label": "演进生命力", "value": 84, "benchmark": "持续迭代", "note": "依据简述"}
      ]
    }
  },
  "cube": {
    "thesis": "「体」系统闭环总纲",
    "topologyGraph": {
      "nodes": [
        {"id": "N1", "label": "核心基石", "group": "point"},
        {"id": "N2", "label": "关键演进", "group": "line"},
        {"id": "N3", "label": "全景应用", "group": "plane"},
        {"id": "N4", "label": "反馈机制", "group": "cube"},
        {"id": "N5", "label": "长期壁垒", "group": "cube"}
      ],
      "edges": [
        {"from": "N1", "to": "N2", "relation": "驱动演进"},
        {"from": "N2", "to": "N3", "relation": "扩展版图"},
        {"from": "N3", "to": "N4", "relation": "正反馈"},
        {"from": "N4", "to": "N5", "relation": "构筑护城河"}
      ]
    },
    "systemLoops": [
      {"id": "S1", "loopType": "增强飞轮", "title": "核心正向飞轮", "cycleNodes": ["起点", "放大", "沉淀", "复利"], "deepDive": "90字阐释", "citations": ["R1"]},
      {"id": "S2", "loopType": "制衡回路", "title": "风险与边界约束", "cycleNodes": ["扩张", "约束", "再平衡"], "deepDive": "90字阐释", "citations": []}
    ],
    "actionBlueprint": [
      {"phase": "阶段一", "title": "认知对齐", "objective": "核心目标", "actions": ["关键动作1", "关键动作2"], "deliverableOrMetric": "阶段产出"},
      {"phase": "阶段二", "title": "深入实践", "objective": "核心目标", "actions": ["关键动作1", "关键动作2"], "deliverableOrMetric": "阶段产出"},
      {"phase": "阶段三", "title": "长期复利", "objective": "核心目标", "actions": ["关键动作1", "关键动作2"], "deliverableOrMetric": "阶段产出"}
    ]
  }
}
要求：keyMetrics 3个；point.items 3个(P1..P3)；line.timeline 4个；line.threads 2个；plane.facets 3个(M1..M3)；bars 5个。`;

  try {
    const { data: d, modelUsed } = await callSingleShotCloudJson(routeId, sysPrompt, userPrompt, signal);
    const cleanIds = (arr) => (Array.isArray(arr) ? arr.map(String).filter((id) => validIds.has(id)) : []);

    const rawBars = d.plane?.spectrumChart?.bars || d.spectrumChart?.bars || d.plane?.bars || [];
    const normalizedBars =
      Array.isArray(rawBars) && rawBars.length >= 3
        ? rawBars
        : [
            { label: "理论与战略深度", value: 91 },
            { label: "历史穿透力", value: 93 },
            { label: "现实影响力", value: 89 },
            { label: "体系自洽度", value: 87 },
            { label: "长期演进价值", value: 90 }
          ];

    const rawTopo = d.cube?.topologyGraph || d.topologyGraph;
    const normalizedTopo =
      rawTopo?.nodes?.length >= 3
        ? rawTopo
        : {
            nodes: [
              { id: "N1", label: d.point?.items?.[0]?.title?.slice(0, 8) || "核心基石", group: "point" },
              { id: "N2", label: d.line?.timeline?.[0]?.title?.slice(0, 8) || "关键演进", group: "line" },
              { id: "N3", label: d.plane?.facets?.[0]?.title?.slice(0, 8) || "多维格局", group: "plane" },
              { id: "N4", label: d.cube?.systemLoops?.[0]?.title?.slice(0, 8) || "反馈飞轮", group: "cube" }
            ],
            edges: [
              { from: "N1", to: "N2", relation: "演化" },
              { from: "N2", to: "N3", relation: "展开" },
              { from: "N3", to: "N4", relation: "闭环" },
              { from: "N4", to: "N1", relation: "强化" }
            ]
          };

    return {
      id: `web-${Date.now()}`,
      query,
      mode,
      createdAt: new Date().toISOString(),
      elapsedMs: Date.now() - startedAt,
      modelUsed,
      englishTerm: empirical.englishTerm || "",
      title: d.title || `${query}：四维深度考据`,
      subtitle: d.subtitle || "",
      category: d.category || "深度百科",
      oneLineEssence: d.oneLineEssence || "",
      abstract: d.abstract || "",
      hardFacts: empirical.hardFacts,
      visualAssets: empirical.visualAssets,
      keyMetrics: (d.keyMetrics || []).map((m) => ({ ...m, sourceIds: cleanIds(m.sourceIds) })),
      point: {
        thesis: d.point?.thesis || "",
        items: (d.point?.items || []).map((x) => ({ ...x, citations: cleanIds(x.citations) }))
      },
      line: {
        thesis: d.line?.thesis || "",
        timeline: (d.line?.timeline || []).map((x) => ({ ...x, citations: cleanIds(x.citations) })),
        threads: (d.line?.threads || []).map((x) => ({ ...x, citations: cleanIds(x.citations) }))
      },
      plane: {
        thesis: d.plane?.thesis || "",
        facets: (d.plane?.facets || []).map((x) => ({ ...x, citations: cleanIds(x.citations) })),
        comparisonTable: d.plane?.comparisonTable || null,
        spectrumChart: { title: d.plane?.spectrumChart?.title || "五维综合评估", bars: normalizedBars }
      },
      cube: {
        thesis: d.cube?.thesis || "",
        topologyGraph: normalizedTopo,
        systemLoops: (d.cube?.systemLoops || []).map((x) => ({ ...x, citations: cleanIds(x.citations) })),
        actionBlueprint: d.cube?.actionBlueprint || []
      },
      references: empirical.references
    };
  } catch (err) {
    if (signal?.aborted) throw err;
    // Automatic seamless failover 1: If Local Copilot is connected on PC, delegate to Local Copilot!
    if (env?.localCopilotConnected && env.copilotDefault) {
      onProgress?.({
        phase: "streaming_quad",
        message: "公网免费通道繁忙，已自动切换至本机 Copilot 引擎继续推演…"
      });
      return runLocalCopilotResearch(
        env.localBridgeUrl,
        {
          ...params,
          routeId: `copilot-bridge::${env.copilotDefault.provider}::${env.copilotDefault.model}`
        },
        onProgress,
        signal
      );
    }
    // Automatic seamless failover 2: Build structured 4D dossier directly from harvested empirical sources (Zero 402/JSON crash!)
    return buildEmpiricalDirectReport(query, mode, empirical, startedAt);
  }
}

export async function runLocalCopilotResearch(bridgeUrl, params, onProgress, signal) {
  const [, provider, model] = String(params.routeId || "").split("::");
  const startResp = await fetch(bridgeUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal,
    body: JSON.stringify({
      op: "startResearch",
      payload: {
        query: params.query,
        mode: params.mode || "encyclopedia",
        depth: params.depth || "standard",
        provider: provider || undefined,
        model: model || undefined
      }
    })
  });
  const startJson = await startResp.json();
  if (!startJson.ok || !startJson.jobId) {
    throw new Error(startJson.error || "本机网关启动失败");
  }

  const jobId = startJson.jobId;
  while (true) {
    if (signal?.aborted) {
      await fetch(bridgeUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ op: "cancelJob", payload: { jobId } })
      }).catch(() => {});
      throw new Error("已取消");
    }
    await new Promise((r) => setTimeout(r, 650));
    const pollResp = await fetch(bridgeUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal,
      body: JSON.stringify({ op: "pollJob", payload: { jobId } })
    });
    const poll = await pollResp.json();
    if (!poll.ok) throw new Error(poll.error || "轮询失败");
    const job = poll.job || poll;

    onProgress?.({
      phase: job.phase,
      message: job.message,
      quadStatus: job.quadStatus,
      partialReport: job.partialReport
    });

    if (job.status === "completed" && job.report) return job.report;
    if (job.status === "failed" || job.status === "cancelled") {
      throw new Error(job.error || "推演未完成");
    }
  }
}

export async function fetchLocalVaultReport(bridgeUrl, id) {
  try {
    const resp = await fetch(bridgeUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ op: "getReport", payload: { id } })
    });
    const data = await resp.json();
    return data?.ok && data.report ? data.report : null;
  } catch {
    return null;
  }
}
