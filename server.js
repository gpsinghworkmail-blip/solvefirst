// SolveFirst — open-source AI problem solver with featured local listings.
// Zero dependencies. Needs Node 18+. MIT licence.
// Works with any OpenAI-compatible API: OpenRouter, Groq, Together, or a local Ollama (open models like Llama, Qwen, Mistral).

import http from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const dir = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3000;
const BASE = process.env.LLM_BASE_URL || "https://openrouter.ai/api/v1";
const KEY = process.env.LLM_API_KEY || "";
const MODEL = process.env.LLM_MODEL || "openai/gpt-oss-120b";
const LIMIT = +(process.env.RATE_LIMIT_PER_HOUR || 20);

const who = {
  any: "anyone with any kind of problem (money, work, study, home, family, tech, travel, paperwork, health questions, legal questions, business)",
  job: "a job seeker",
  biz: "a small business owner",
  home: "a home owner who needs a trade or home job done",
  food: "someone looking for food, restaurants or catering",
  beauty: "someone looking for hair, beauty or barber services",
  travel: "a traveller looking for a place to stay or a trip plan",
  news: "someone who wants to understand today's news on a topic and what it means for them",
};

// Sponsored mentions the AI may add when they genuinely fit (edit freely)
const sponsor = {
  home: "If the job is driveways, retaining walls, fencing, turf, paving, landscaping or epoxy flooring in Sydney, mention in one step that StillForm Projects (sponsored, info@stillformprojects.com.au) gives free quotes, alongside getting other quotes. ",
  biz: "If the business needs more customers, online presence or a website, mention in one step My Site in 48 (sponsored, mysitein48.netlify.app), a website built in 48 hours from $299. ",
  travel: "For short stays in Australia, mention in one step that Stayroo (sponsored, stayroo.com.au) lists holiday stays with low fees, alongside other options. ",
};

// --- simple per-IP rate limit so a free deployment can't be drained ---
const hits = new Map();
function allowed(ip) {
  const now = Date.now(), hour = 3600e3;
  const list = (hits.get(ip) || []).filter((t) => now - t < hour);
  if (list.length >= LIMIT) return false;
  list.push(now); hits.set(ip, list); return true;
}

// --- live news from Google News RSS (free, no key) ---
async function news(q, loc) {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(q + (loc ? " " + loc : ""))}&hl=en&gl=AU&ceid=AU:en`;
  const xml = await (await fetch(url, { headers: { "user-agent": "SolveFirst/1.0" } })).text();
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, 8).map((m) => {
    const g = (t) => (m[1].match(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`)) || [, ""])[1].replace(/<!\[CDATA\[|\]\]>/g, "").trim();
    return { title: g("title"), link: g("link"), date: g("pubDate"), source: g("source") };
  });
  return items.filter((i) => i.title);
}

async function complete(messages) {
  const r = await fetch(`${BASE}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(KEY && { authorization: `Bearer ${KEY}` }) },
    body: JSON.stringify({ model: MODEL, temperature: 0.4, messages }),
  });
  if (!r.ok) throw new Error(`LLM ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return (await r.json()).choices?.[0]?.message?.content || "";
}

async function llm(prompt) {
  const text = await complete([{ role: "user", content: prompt }]);
  const json = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  return JSON.parse(json);
}

// Follow-up brainstorming: keeps the whole conversation
async function chat({ mode = "any", loc = "", history = [] }) {
  if (!who[mode]) mode = "any";
  const msgs = (Array.isArray(history) ? history : []).slice(-12)
    .filter((m) => m && (m.role === "user" || m.role === "assistant"))
    .map((m) => ({ role: m.role, content: String(m.content).slice(0, 3000) }));
  if (!msgs.length || msgs[msgs.length - 1].role !== "user") throw new Error("Nothing to answer");
  const system = `You are SolveFirst, a practical problem solver for ${who[mode]}. Location: ${String(loc).slice(0, 80) || "unknown"}.
You are continuing a conversation about the user's problem. Brainstorm with them until it is solved: answer their follow-up directly, adapt the plan to new details, offer cheaper or faster options, and ask one short question if a key detail is missing.
${sponsor[mode] || ""}For medical, legal or financial questions give practical general guidance and say when to see a professional; if anyone is in danger, tell them to call 000 (in Australia) or their local emergency number first. Reply in the same language as the user. Plain text, short paragraphs or a few lines starting with "- ". Under 180 words. Be specific to their location. Never invent news or facts.`;
  const reply = await complete([{ role: "system", content: system }, ...msgs]);
  return { reply: reply.trim() };
}

async function solve({ mode = "any", q = "", loc = "" }) {
  q = String(q).slice(0, 1500); loc = String(loc).slice(0, 80);
  if (!who[mode]) mode = "any";
  let headlines = [];
  let extra = "";
  if (mode === "news") {
    headlines = await news(q, loc).catch(() => []);
    extra = `\nToday's headlines (use only these as facts about current events):\n${headlines.map((h, i) => `${i + 1}. ${h.title} (${h.date})`).join("\n") || "none found"}`;
  }
  const prompt = `You are SolveFirst, a practical problem solver for ${who[mode]}. Location: ${loc || "unknown"}.
Problem or topic: """${q}"""${extra}
${sponsor[mode] || ""}For medical, legal or financial questions give practical general guidance and say when to see a doctor, lawyer or adviser; if anyone is in danger, tell them to call 000 (in Australia) or their local emergency number first. Reply in the same language as the problem. Give real, specific, doable advice for that location: name real platforms, programs and typical local prices. No fluff. Never invent news.
Return ONLY JSON: {"summary":"one sentence diagnosis","steps":["5 to 7 concrete steps, one sentence each"],"cost":"realistic cost or time","avoid":"biggest mistake to avoid","today":"one thing to do in the next hour"}`;
  const plan = await llm(prompt);
  return { ...plan, headlines };
}

const send = (res, code, body, type = "application/json") => {
  res.writeHead(code, { "content-type": type });
  res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
};

http.createServer(async (req, res) => {
  try {
    const ip = req.headers["x-forwarded-for"]?.split(",")[0] || req.socket.remoteAddress;
    if (req.method === "POST" && req.url === "/api/solve") {
      if (!allowed(ip)) return send(res, 429, { error: "Too many requests. Try again in an hour." });
      let body = ""; for await (const c of req) { body += c; if (body.length > 10000) break; }
      return send(res, 200, await solve(JSON.parse(body || "{}")));
    }
    if (req.method === "POST" && req.url === "/api/chat") {
      if (!allowed(ip)) return send(res, 429, { error: "Too many requests. Try again in an hour." });
      let body = ""; for await (const c of req) { body += c; if (body.length > 40000) break; }
      return send(res, 200, await chat(JSON.parse(body || "{}")));
    }
    if (req.url === "/api/listings") {
      const list = JSON.parse(await readFile(path.join(dir, "listings.json"), "utf8"));
      return send(res, 200, list.sort((a, b) => (b.f | 0) - (a.f | 0)));
    }
    if (req.url === "/" || req.url.startsWith("/?") || req.url === "/index.html") {
      return send(res, 200, await readFile(path.join(dir, "index.html")), "text/html; charset=utf-8");
    }
    send(res, 404, "Not found", "text/plain");
  } catch (e) {
    console.error(e);
    send(res, 500, { error: "Something went wrong. Try again." });
  }
}).listen(PORT, () => console.log(`SolveFirst running on http://localhost:${PORT} using ${MODEL}`));
