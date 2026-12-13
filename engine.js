/* 知否 ZhiFou · 双模混合模型路由（本机 Copilot 直连 + Boop 同源 Qwen / GitHub 免费模型）与浏览器实证引擎 */

const LOCAL_COPILOT_API = "http://127.0.0.1:3080/wanwu-bida/api";
const POLLINATIONS_OPENAI_URL = "https://text.pollinations.ai/openai";
const ZHIFOU_CFG_KEY = "zhifou_model_cfg_v1";
const BOOP_SHARED_CFG_KEY = "boop_cloud_ai_v1"; // Same-origin (qingyumin.github.io) automatic Qwen key sharing!

export const BUILTIN_PUBLIC_MODELS = [
  {
    id: "qwen-cloud::Qwen/Qwen2.5-7B-Instruct",
    group: "GitHub / 云端免费千问与免密引擎（同 Boop）",
    label: "Qwen2.5-7B-Instruct · 通义千问免费主力模型",
    provider: "qwen-cloud",
    model: "Qwen/Qwen2.5-7B-Instruct"
  },
  {
    id: "cloud-free::openai-fast",
    group: "GitHub / 云端免费千问与免密引擎（同 Boop）",
    label: "Cloud Free · 公网免密零配置直连引擎 (GPT-6 Luna)",
    provider: "cloud-free",
    model: "openai-fast"
  },
  {
    id: "qwen-cloud::Qwen/Qwen2.5-Coder-32B-Instruct",
    group: "GitHub / 云端免费千问与免密引擎（同 Boop）",
    label: "Qwen2.5-32B-Instruct · 千问深度推理增强版",
    provider: "qwen-cloud",
    model: "Qwen/Qwen2.5-Coder-32B-Instruct"
  },
  {
    id: "github-models::openai/gpt-4o-mini",
    group: "GitHub Models 官方免费模型库",
    label: "GitHub Models · GPT-4o-mini (免费额度)",
    provider: "github-models",
    model: "openai/gpt-4o-mini"
  },
  {
    id: "github-models::deepseek/DeepSeek-V3-0324",
    group: "GitHub Models 官方免费模型库",
    label: "GitHub Models · DeepSeek-V3 (免费额度)",
    provider: "github-models",
    model: "deepseek/DeepSeek-V3-0324"
  },
  {
    id: "dashscope::qwen-plus",
    group: "GitHub / 云端免费千问与免密引擎（同 Boop）",
    label: "阿里云百炼 · Qwen-Plus",
    provider: "dashscope",
    model: "qwen-plus"
  }
];

export function loadUserModelConfig() {
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(ZHIFOU_CFG_KEY) || "{}");
  } catch {
    saved = {};
  }
  // Inherit SiliconFlow / DashScope Qwen key from Boop if on same origin (qingyumin.github.io)
  let boopSaved = {};
  try {
    boopSaved = JSON.parse(localStorage.getItem(BOOP_SHARED_CFG_KEY) || "{}");
  } catch {
    boopSaved = {};
  }

  return {
    qwenApiKey: saved.qwenApiKey || (boopSaved.baseUrl?.includes("siliconflow") ? boopSaved.apiKey : "") || "",
    qwenBaseUrl: saved.qwenBaseUrl || "https://api.siliconflow.cn/v1",
    dashscopeKey: saved.dashscopeKey || (boopSaved.baseUrl?.includes("aliyuncs") ? boopSaved.apiKey : "") || "",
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

/**
 * Probe Local DSH Copilot Bridge (127.0.0.1:3080) + Local Ollama Qwen (127.0.0.1:11434).
 */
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

  // 1. Probe Local DSH Copilot Gateway
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 2200);
    const resp = await fetch(result.localBridgeUrl, {
      method: "GET",
      signal: ctrl.signal
    });
    clearTimeout(timer);
    if (resp.ok) {
      const data = await resp.json();
      if (data && data.ok) {
        result.localCopilotConnected = true;
        result.copilotDefault = data.models?.current || null;
        result.copilotModels = (data.models?.options || []).map((m) => ({
          id: `copilot-bridge::${m.provider}::${m.model}`,
          group: `本机 Copilot 与 DSH 直连模型 (${m.provider})`,
          label: `${m.modelName || m.model} (${m.provider})`,
          provider: m.provider,
          model: m.model
        }));
        result.localVaultSummaries = data.reports || [];
        result.localInitialReport = data.initialReport || null;
      }
    }
  } catch {
    // Expected on public visitors' devices where local DSH is not running
  }

  // 2. Probe Local Ollama (for locally installed Qwen models)
  try {
    const ctrl2 = new AbortController();
    const timer2 = setTimeout(() => ctrl2.abort(), 1400);
    const r2 = await fetch("http://127.0.0.1:11434/api/tags", { signal: ctrl2.signal });
    clearTimeout(timer2);
    if (r2.ok) {
      const d2 = await r2.json();
      const tags = Array.isArray(d2?.models) ? d2.models : [];
      result.ollamaModels = tags.slice(0, 10).map((t) => ({
        id: `ollama::${t.name}`,
        group: "本机离线千问 / Ollama 模型",
        label: `Ollama · ${t.name}`,
        provider: "ollama",
        model: t.name
      }));
    }
  } catch {
    // Ollama not running locally
  }

  return result;
}

/* ---------------- Browser-Direct 5-Source Empirical Harvester ---------------- */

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
  const latin = raw
    .split(/[^a-z0-9\u4e00-\u9fff]+/)
    .filter((t) => t.length >= 2);
  const cjk = [];
  const runs = raw.match(/[\u4e00-\u9fff]{2,}/g) || [];
  for (const run of runs) {
    cjk.push(run);
    if (run.length >= 4) {
      for (let i = 0; i <= run.length - 2; i += 1) {
        cjk.push(run.slice(i, i + 2));
      }
    }
  }
  return [...new Set([...latin, ...cjk])];
}

function isRelevantHit(title, snippet, queryStr, enTitle = "") {
  const hay = `${title || ""} ${snippet || ""}`.toLowerCase();
  const tokens = [
    ...extractMatchTokens(queryStr),
    ...extractMatchTokens(enTitle)
  ];
  if (!tokens.length) return true;
  let hits = 0;
  for (const tk of tokens) {
    if (tk.length >= 2 && hay.includes(tk)) hits += 1;
  }
  return hits >= 1;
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
  onProgress?.({
    phase: "harvesting",
    message: `正在并发检索中英维基百科、Crossref DOI、OpenAlex 学术图谱与馆藏书目…`
  });

  // Step 1: Chinese Wikipedia + English langlink resolution!
  const zhWikiUrl = `https://zh.wikipedia.org/w/api.php?action=query&prop=extracts|pageimages|langlinks|categories&exintro=1&explaintext=1&piprop=thumbnail&pithumbsize=640&lllang=en&cllimit=8&redirects=1&titles=${encodeURIComponent(
    query
  )}&format=json&origin=*`;

  let zhPage = null;
  let resolvedEnTerm = "";
  const visualAssets = [];
  const hardFacts = [];
  const references = [];

  const zhData = await fetchJsonWithTimeout(zhWikiUrl, 4500);
  if (zhData?.query?.pages) {
    const first = Object.values(zhData.query.pages)[0];
    if (first && !first.missing && first.extract) {
      zhPage = first;
      resolvedEnTerm = first.langlinks?.[0]?.["*"] || "";
      if (first.thumbnail?.source) {
        visualAssets.push({
          title: first.title || query,
          imageUrl: first.thumbnail.source,
          sourceUrl: `https://zh.wikipedia.org/wiki/${encodeURIComponent(first.title || query)}`,
          attribution: "Wikipedia Commons 实证影像"
        });
      }
      const sentences = String(first.extract)
        .split(/[。；\n]/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 10 && s.length <= 95)
        .slice(0, 6);
      hardFacts.push(...sentences);

      references.push({
        kind: "encyclopedia",
        verificationBadge: "中文维基百科",
        title: `${first.title} — 维基百科权威词条`,
        authors: "Wikipedia Contributors",
        year: String(new Date().getFullYear()),
        venue: "Wikipedia (zh)",
        url: `https://zh.wikipedia.org/wiki/${encodeURIComponent(first.title)}`,
        snippet: String(first.extract).slice(0, 320)
      });
    }
  }

  // Fallback search on zh.wikipedia if exact title missed
  if (!zhPage) {
    const srchUrl = `https://zh.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      query
    )}&srlimit=2&format=json&origin=*`;
    const srch = await fetchJsonWithTimeout(srchUrl, 4000);
    const hitTitle = srch?.query?.search?.[0]?.title;
    if (hitTitle) {
      const retryUrl = `https://zh.wikipedia.org/w/api.php?action=query&prop=extracts|pageimages|langlinks&exintro=1&explaintext=1&piprop=thumbnail&pithumbsize=640&lllang=en&redirects=1&titles=${encodeURIComponent(
        hitTitle
      )}&format=json&origin=*`;
      const retryData = await fetchJsonWithTimeout(retryUrl, 4000);
      const p = retryData?.query?.pages ? Object.values(retryData.query.pages)[0] : null;
      if (p && !p.missing && p.extract) {
        resolvedEnTerm = p.langlinks?.[0]?.["*"] || "";
        if (p.thumbnail?.source) {
          visualAssets.push({
            title: p.title,
            imageUrl: p.thumbnail.source,
            sourceUrl: `https://zh.wikipedia.org/wiki/${encodeURIComponent(p.title)}`,
            attribution: "Wikipedia Commons 实证影像"
          });
        }
        references.push({
          kind: "encyclopedia",
          verificationBadge: "中文维基百科",
          title: `${p.title} — 维基百科词条`,
          authors: "Wikipedia Contributors",
          year: String(new Date().getFullYear()),
          venue: "Wikipedia (zh)",
          url: `https://zh.wikipedia.org/wiki/${encodeURIComponent(p.title)}`,
          snippet: String(p.extract).slice(0, 300)
        });
      }
    }
  }

  const academicQuery = resolvedEnTerm || query;

  // Step 2: Parallel English Wikipedia + Crossref DOI + OpenAlex + Open Library
  const [enWiki, crossref, openAlex, openLib] = await Promise.all([
    resolvedEnTerm
      ? fetchJsonWithTimeout(
          `https://en.wikipedia.org/w/api.php?action=query&prop=extracts|pageimages&exintro=1&explaintext=1&piprop=thumbnail&pithumbsize=640&redirects=1&titles=${encodeURIComponent(
            resolvedEnTerm
          )}&format=json&origin=*`,
          4500
        )
      : Promise.resolve(null),
    fetchJsonWithTimeout(
      `https://api.crossref.org/works?query=${encodeURIComponent(academicQuery)}&rows=5&select=DOI,title,author,issued,container-title,abstract`,
      5000
    ),
    fetchJsonWithTimeout(
      `https://api.openalex.org/works?search=${encodeURIComponent(academicQuery)}&per-page=5&sort=cited_by_count:desc`,
      5000
    ),
    fetchJsonWithTimeout(
      `https://openlibrary.org/search.json?q=${encodeURIComponent(academicQuery)}&limit=4`,
      4800
    )
  ]);

  if (enWiki?.query?.pages) {
    const ep = Object.values(enWiki.query.pages)[0];
    if (ep && !ep.missing && ep.extract) {
      if (!visualAssets.length && ep.thumbnail?.source) {
        visualAssets.push({
          title: ep.title,
          imageUrl: ep.thumbnail.source,
          sourceUrl: `https://en.wikipedia.org/wiki/${encodeURIComponent(ep.title)}`,
          attribution: "English Wikipedia Visual"
        });
      }
      references.push({
        kind: "encyclopedia",
        verificationBadge: "English Wikipedia",
        title: `${ep.title} — English Wikipedia Overview`,
        authors: "Wikipedia Contributors",
        year: String(new Date().getFullYear()),
        venue: "Wikipedia (en)",
        url: `https://en.wikipedia.org/wiki/${encodeURIComponent(ep.title)}`,
        snippet: String(ep.extract).slice(0, 300)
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
      verificationBadge: "Crossref DOI 核验",
      title,
      authors: authors || "Academic Authors",
      year: String(yr || "n.d."),
      venue: (Array.isArray(item["container-title"]) ? item["container-title"][0] : item["container-title"]) || "Peer-Reviewed Journal",
      doi,
      url: `https://doi.org/${doi}`,
      snippet: rawAbs.slice(0, 260) || `DOI 权威索引论文 (${doi})`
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
      verificationBadge: `OpenAlex 高引 (${w.cited_by_count || 0})`,
      title: w.title,
      authors: authors || "Scholarly Authors",
      year: String(w.publication_year || ""),
      venue: w.primary_location?.source?.display_name || "OpenAlex Scholarly Graph",
      doi: doiClean,
      url,
      snippet: abs || `学术被引频次：${w.cited_by_count || 0} 次`
    });
  }

  for (const bk of openLib?.docs || []) {
    if (!bk?.title || !bk?.key) continue;
    if (!isRelevantHit(bk.title, (bk.subject || []).slice(0, 5).join(" "), query, resolvedEnTerm)) continue;
    references.push({
      kind: "book",
      verificationBadge: "Open Library 馆藏专著",
      title: bk.title,
      authors: (bk.author_name || []).slice(0, 3).join(", ") || "Book Author",
      year: String(bk.first_publish_year || ""),
      venue: "Open Library Catalog",
      url: `https://openlibrary.org${bk.key}`,
      snippet: `首版年份：${bk.first_publish_year || "详考"} · 馆藏版次：${bk.edition_count || 1} 版`
    });
  }

  // Assign [R1..Rn] IDs
  const numberedRefs = references.slice(0, 16).map((r, idx) => ({
    ...r,
    id: `R${idx + 1}`
  }));

  return {
    englishTerm: resolvedEnTerm,
    visualAssets,
    hardFacts: [...new Set(hardFacts)].slice(0, 10),
    references: numberedRefs
  };
}

/* ---------------- Cloud / Qwen / Ollama Chat Completion Caller ---------------- */

function parseLooseJson(text) {
  const raw = String(text || "").trim();
  const stripped = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  try {
    return JSON.parse(stripped);
  } catch {
    const start = stripped.indexOf("{");
    const end = stripped.lastIndexOf("}");
    if (start >= 0 && end > start) {
      return JSON.parse(stripped.slice(start, end + 1));
    }
    throw new Error("模型返回格式解析失败，请重试或切换模型。");
  }
}

async function callCloudModelJson(routeId, systemPrompt, userPrompt, signal) {
  const cfg = loadUserModelConfig();
  const [provider, modelName] = String(routeId || "cloud-free::openai-fast").split("::");

  let endpoint = POLLINATIONS_OPENAI_URL;
  let headers = { "Content-Type": "application/json" };
  let bodyModel = "openai-fast";
  let activeLabel = "Cloud Free Engine";

  if (provider === "ollama") {
    endpoint = "http://127.0.0.1:11434/v1/chat/completions";
    bodyModel = modelName || "qwen2.5:7b";
    activeLabel = `Ollama (${bodyModel})`;
  } else if (provider === "qwen-cloud" && cfg.qwenApiKey) {
    endpoint = `${cfg.qwenBaseUrl.replace(/\/+$/, "")}/chat/completions`;
    headers.Authorization = `Bearer ${cfg.qwenApiKey}`;
    bodyModel = modelName || "Qwen/Qwen2.5-7B-Instruct";
    activeLabel = bodyModel;
  } else if (provider === "dashscope" && cfg.dashscopeKey) {
    endpoint = "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions";
    headers.Authorization = `Bearer ${cfg.dashscopeKey}`;
    bodyModel = modelName || "qwen-plus";
    activeLabel = `DashScope (${bodyModel})`;
  } else if (provider === "github-models" && cfg.githubToken) {
    endpoint = "https://models.github.ai/inference/chat/completions";
    headers.Authorization = `Bearer ${cfg.githubToken}`;
    bodyModel = modelName || "openai/gpt-4o-mini";
    activeLabel = `GitHub Models (${bodyModel})`;
  } else {
    // Zero-key free public cloud fallback (works for everyone on GitHub Pages with 0 keys!)
    endpoint = POLLINATIONS_OPENAI_URL;
    bodyModel = "openai-fast";
    activeLabel =
      provider === "qwen-cloud"
        ? `${modelName} (免密云端通道)`
        : "Cloud Free (免密直连)";
  }

  const resp = await fetch(endpoint, {
    method: "POST",
    headers,
    signal,
    body: JSON.stringify({
      model: bodyModel,
      temperature: 0.25,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt }
      ]
    })
  });

  if (!resp.ok) {
    // Graceful fallback to Pollinations zero-key endpoint if custom key quota expired
    if (endpoint !== POLLINATIONS_OPENAI_URL) {
      const fb = await fetch(POLLINATIONS_OPENAI_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal,
        body: JSON.stringify({
          model: "openai-fast",
          temperature: 0.25,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt }
          ]
        })
      });
      if (fb.ok) {
        const fbData = await fb.json();
        const fbTxt = fbData?.choices?.[0]?.message?.content || "";
        return { data: parseLooseJson(fbTxt), modelUsed: `${activeLabel} → 免密容灾直连` };
      }
    }
    throw new Error(`模型接口响应异常 (HTTP ${resp.status})`);
  }

  const json = await resp.json();
  const content = json?.choices?.[0]?.message?.content || "";
  return { data: parseLooseJson(content), modelUsed: activeLabel };
}

/**
 * Execute full 4D research in Public Browser Mode (when local Copilot server is absent or user explicitly picks a cloud/Qwen model).
 */
export async function runBrowserCloudResearch(params, onProgress, signal) {
  const { query, mode = "encyclopedia", depth = "standard", focusAngle = "", routeId } = params;
  const startedAt = Date.now();

  const empirical = await harvestBrowserEmpiricalSources(query, onProgress);
  const refContext = empirical.references
    .map((r) => `[${r.id}] ${r.title} (${r.venue}, ${r.year}): ${r.snippet}`)
    .join("\n");
  const validIds = new Set(empirical.references.map((r) => r.id));

  onProgress?.({
    phase: "streaming_quad",
    message: `已锁定 ${empirical.references.length} 条中英实证信源，正在并发推演「点·线」与「面·体」双翼长卷…`,
    quadStatus: { point: "streaming", line: "streaming", plane: "streaming", cube: "streaming" }
  });

  const sysPrompt = `你是「知否 ZhiFou」首席百科考据与商业研报总编。请严格基于用户给定主题与实证信源编号 [R1]..[R${empirical.references.length}]，仅输出合法的 JSON 对象（不要包含任何 Markdown 代码块标记或解释文字）。严禁编造信源列表之外的 [R#] 编号。语言必须专业、凝练、客观、商业清晰。`;

  const wingAPrompt = `请对主题「${query}」${empirical.englishTerm ? ` (${empirical.englishTerm})` : ""}（模式：${mode}，侧重：${focusAngle || "全维深度考据"}）生成报告头部、一「点（第一性原理）」与二「线（历史演进与因果链）」JSON：
可引用实证文献：
${refContext || "暂无外部文献，请标注常识考据且留空 citations 数组"}

严格返回如下 JSON 结构：
{
  "title": "主标题（含《${query}》）",
  "subtitle": "一句话深度副标题",
  "category": "学科或行业分类",
  "oneLineEssence": "50字以内一针见血的本质奇点定义",
  "abstract": "160-240字总纲导读，阐述其核心机制、历史坐标与现实意义",
  "keyMetrics": [
    {"label": "关键定量/里程碑指标名", "value": "核心数值或年代", "note": "简要背景说明", "sourceIds": ["R1"]}
  ],
  "point": {
    "thesis": "「点」维度核心论断",
    "items": [
      {"id": "P1", "tag": "本质公理", "epistemicType": "第一性原理", "title": "小标题", "summary": "核心结论句", "deepDive": "120-180字深度剖析", "anchorFormulaOrFact": "核心公式/定律/史实锚点", "citations": ["R1"]}
    ]
  },
  "line": {
    "thesis": "「线」维度演化总纲",
    "timeline": [
      {"eraOrYear": "年份或阶段", "title": "关键节点事件", "detail": "具体演进细节", "significance": "历史或产业拐点意义", "citations": ["R1"]}
    ],
    "threads": [
      {"id": "L1", "lineType": "因果传导链", "title": "脉络标题", "causalChain": ["动因A", "机制B", "突破C", "格局D"], "deepDive": "120-160字机理推演", "citations": ["R2"]}
    ]
  }
}
要求：keyMetrics 3-4个；point.items 3-4个(P1..P4)；line.timeline 4-5个；line.threads 2-3个(L1..L3)。`;

  const wingBPrompt = `请对主题「${query}」${empirical.englishTerm ? ` (${empirical.englishTerm})` : ""}（模式：${mode}，深度：${depth}）生成三「面（全景版图、对比矩阵与五维量化谱系）」与四「体（立体耦合拓扑、反馈飞轮与三阶段行动方案）」JSON：
可引用实证文献：
${refContext || "暂无外部文献"}

严格返回如下 JSON 结构：
{
  "plane": {
    "thesis": "「面」维度全景格局总纲",
    "facets": [
      {"id": "M1", "shareOrWeight": "核心支柱", "role": "结构定位", "title": "流派/板块名称", "deepDive": "120-160字深度剖析", "pros": "核心优势与成立边界", "cons": "主要局限或现实约束", "citations": ["R1"]}
    ],
    "comparisonTable": {
      "caption": "核心路线/学派/阶段横向对标矩阵",
      "columns": ["对比维度", "方案/范式 A", "方案/范式 B", "方案/范式 C"],
      "rows": [
        ["底层机理", "...", "...", "..."],
        ["代表载体/人物", "...", "...", "..."],
        ["核心优势", "...", "...", "..."],
        ["瓶颈与代价", "...", "...", "..."]
      ]
    },
    "spectrumChart": {
      "title": "五维结构张力与成熟度量化评估",
      "unit": "综合指数",
      "bars": [
        {"label": "理论完备度", "value": 88, "benchmark": "学科标杆", "note": "简要依据"},
        {"label": "历史穿透力", "value": 92, "benchmark": "跨周期验证", "note": "简要依据"},
        {"label": "商业/现实转化", "value": 80, "benchmark": "规模应用", "note": "简要依据"},
        {"label": "生态耦合度", "value": 85, "benchmark": "跨域协同", "note": "简要依据"},
        {"label": "演进确定性", "value": 79, "benchmark": "前沿演进", "note": "简要依据"}
      ]
    }
  },
  "cube": {
    "thesis": "「体」维度系统涌现与知行合一总纲",
    "topologyGraph": {
      "nodes": [
        {"id": "N1", "label": "核心要素1", "group": "point"},
        {"id": "N2", "label": "演化驱动2", "group": "line"},
        {"id": "N3", "label": "应用版图3", "group": "plane"},
        {"id": "N4", "label": "制度/生态4", "group": "cube"},
        {"id": "N5", "label": "反馈闭环5", "group": "cube"},
        {"id": "N6", "label": "约束边界6", "group": "plane"}
      ],
      "edges": [
        {"from": "N1", "to": "N2", "relation": "奠定基石"},
        {"from": "N2", "to": "N3", "relation": "催化扩散"},
        {"from": "N3", "to": "N4", "relation": "生态重塑"},
        {"from": "N4", "to": "N5", "relation": "正反馈强化"},
        {"from": "N6", "to": "N3", "relation": "边界制衡"}
      ]
    },
    "systemLoops": [
      {"id": "S1", "loopType": "增强飞轮 (R)", "title": "正向增长/演化闭环", "cycleNodes": ["节点1", "节点2", "节点3", "节点1"], "deepDive": "110-150字系统动力学阐释", "citations": ["R1"]},
      {"id": "S2", "loopType": "调节回路 (B)", "title": "风险约束/均衡阻尼", "cycleNodes": ["约束1", "摩擦2", "再平衡3"], "deepDive": "110-150字制衡机制阐释", "citations": []}
    ],
    "actionBlueprint": [
      {"phase": "第一阶段", "title": "认知建模与基线校准", "objective": "核心目标", "actions": ["关键动作1", "关键动作2"], "deliverableOrMetric": "可衡量产出"},
      {"phase": "第二阶段", "title": "机制验证与局部突破", "objective": "核心目标", "actions": ["关键动作1", "关键动作2"], "deliverableOrMetric": "可衡量产出"},
      {"phase": "第三阶段", "title": "生态协同与长期演进", "objective": "核心目标", "actions": ["关键动作1", "关键动作2"], "deliverableOrMetric": "可衡量产出"}
    ]
  }
}
要求：plane.facets 3个(M1..M3)；spectrumChart.bars 5个（value为40-98整数）。`;

  const [resA, resB] = await Promise.all([
    callCloudModelJson(routeId, sysPrompt, wingAPrompt, signal),
    callCloudModelJson(routeId, sysPrompt, wingBPrompt, signal)
  ]);

  const cleanIds = (arr) =>
    Array.isArray(arr) ? arr.map(String).filter((id) => validIds.has(id)) : [];

  const a = resA.data || {};
  const b = resB.data || {};

  const report = {
    id: `web-${Date.now()}`,
    query,
    mode,
    depth,
    focusAngle,
    createdAt: new Date().toISOString(),
    elapsedMs: Date.now() - startedAt,
    modelUsed: resA.modelUsed,
    englishTerm: empirical.englishTerm || "",
    title: a.title || `《${query}》：点·线·面·体四维深度考据`,
    subtitle: a.subtitle || "跨学科实证解构与全景系统推演",
    category: a.category || "综合研报",
    oneLineEssence: a.oneLineEssence || "",
    abstract: a.abstract || "",
    hardFacts: empirical.hardFacts,
    visualAssets: empirical.visualAssets,
    keyMetrics: (a.keyMetrics || []).map((m) => ({ ...m, sourceIds: cleanIds(m.sourceIds) })),
    outlineSummary: {
      pointAngles: (a.point?.items || []).map((x) => `${x.id} ${x.title}`),
      lineThreads: (a.line?.threads || []).map((x) => `${x.id} ${x.title}`),
      planeFacets: (b.plane?.facets || []).map((x) => `${x.id} ${x.title}`),
      cubeSynthesis: b.cube?.thesis || ""
    },
    point: {
      thesis: a.point?.thesis || "",
      items: (a.point?.items || []).map((x) => ({ ...x, citations: cleanIds(x.citations) }))
    },
    line: {
      thesis: a.line?.thesis || "",
      timeline: (a.line?.timeline || []).map((x) => ({ ...x, citations: cleanIds(x.citations) })),
      threads: (a.line?.threads || []).map((x) => ({ ...x, citations: cleanIds(x.citations) }))
    },
    plane: {
      thesis: b.plane?.thesis || "",
      facets: (b.plane?.facets || []).map((x) => ({ ...x, citations: cleanIds(x.citations) })),
      comparisonTable: b.plane?.comparisonTable || null,
      spectrumChart: b.plane?.spectrumChart || null
    },
    cube: {
      thesis: b.cube?.thesis || "",
      topologyGraph: b.cube?.topologyGraph || null,
      systemLoops: (b.cube?.systemLoops || []).map((x) => ({ ...x, citations: cleanIds(x.citations) })),
      actionBlueprint: b.cube?.actionBlueprint || [],
      epistemicBoundaries: []
    },
    references: empirical.references
  };

  return report;
}

/**
 * Execute research via Local DSH Copilot Gateway (127.0.0.1:3080/wanwu-bida/api) with live job polling!
 */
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
        mode: params.mode,
        depth: params.depth,
        focusAngle: params.focusAngle,
        provider: provider || undefined,
        model: model || undefined
      }
    })
  });
  const startJson = await startResp.json();
  if (!startJson.ok || !startJson.jobId) {
    throw new Error(startJson.error || "本机 Copilot 网关启动推演失败");
  }

  const jobId = startJson.jobId;
  while (true) {
    if (signal?.aborted) {
      await fetch(bridgeUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ op: "cancelJob", payload: { jobId } })
      }).catch(() => {});
      throw new Error("已取消推演");
    }
    await new Promise((r) => setTimeout(r, 950));
    const pollResp = await fetch(bridgeUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal,
      body: JSON.stringify({ op: "pollJob", payload: { jobId } })
    });
    const poll = await pollResp.json();
    if (!poll.ok) throw new Error(poll.error || "轮询本机任务失败");

    onProgress?.({
      phase: poll.phase,
      message: poll.message,
      quadStatus: poll.quadStatus,
      partialReport: poll.partialReport
    });

    if (poll.status === "completed" && poll.report) {
      return poll.report;
    }
    if (poll.status === "failed" || poll.status === "cancelled") {
      throw new Error(poll.error || "推演中断");
    }
  }
}
