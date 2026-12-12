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
const REPORT_KEY = process.env.REPORT_KEY || "";
// Optional Stripe (or any) payment links shown after a business requests a spot
const PAY_FEATURED = process.env.PAYMENT_LINK_FEATURED || "";
const PAY_PRO = process.env.PAYMENT_LINK_PRO || "";
// Optional free permanent storage for lead stats (upstash.com). Without it, stats live in memory and reset when the server restarts.
const UP_URL = process.env.UPSTASH_REDIS_REST_URL || "";
const UP_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || "";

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

// ---------- listings ----------
async function listings() {
  try { return JSON.parse(await readFile(path.join(dir, "listings.json"), "utf8")); } catch { return []; }
}
// Area matching: a listing's "areas" are the suburbs/regions it serves.
// No areas, or "Australia"/"Online"/"Anywhere" = serves everyone. "Sydney" also matches any NSW location.
const WIDE = ["australia", "online", "anywhere", "everywhere", "australia wide"];
function serves(b, loc) {
  const areas = (b.areas || []).map((a) => String(a).toLowerCase().trim()).filter(Boolean);
  if (!areas.length || areas.some((a) => WIDE.includes(a))) return true;
  const l = String(loc || "").toLowerCase();
  if (!l) return false;
  return areas.some((a) => l.includes(a) || (a === "sydney" && /\bnsw\b|new south wales/.test(l)));
}
// Pro listings get named in AI answers when they fit the question AND serve the person's area
async function sponsorFor(mode, loc) {
  const pros = (await listings()).filter((b) => b.pro && (mode === "any" || b.c === mode) && serves(b, loc)).slice(0, 3);
  if (!pros.length) return { text: "", names: [] };
  const text = pros.map((b) =>
    `If it genuinely fits the problem, mention in one step ${b.n} (sponsored${b.a ? ", " + b.a : ""}${b.p ? ", " + b.p : ""}${b.u ? ", " + b.u.replace(/^https?:\/\//, "").replace(/\/$/, "") : ""}): ${b.m || b.d}. Present it alongside other options, never as the only one. `).join("");
  return { text, names: pros.map((b) => b.n) };
}

// ---------- lead stats: views, website clicks, calls, AI mentions ----------
const mem = {};
const month = () => new Date().toISOString().slice(0, 7);
async function up(cmd) {
  const r = await fetch(UP_URL, { method: "POST", headers: { authorization: `Bearer ${UP_TOKEN}`, "content-type": "application/json" }, body: JSON.stringify(cmd) });
  return (await r.json()).result;
}
async function bump(name, ev, n = 1) {
  if (!["view", "web", "call", "ai", "lead"].includes(ev) || typeof name !== "string" || name.length > 80) return;
  const key = `stats:${month()}`, field = `${name}|${ev}`;
  if (UP_URL && UP_TOKEN) { try { await up(["HINCRBY", key, field, n]); return; } catch (e) { console.error("stats", e.message); } }
  mem[key] = mem[key] || {}; mem[key][field] = (mem[key][field] || 0) + n;
}
async function stats(m) {
  const key = `stats:${m}`;
  let flat = {};
  if (UP_URL && UP_TOKEN) {
    try { const a = (await up(["HGETALL", key])) || []; for (let i = 0; i < a.length; i += 2) flat[a[i]] = +a[i + 1]; } catch (e) { console.error("stats", e.message); }
  } else flat = mem[key] || {};
  const out = {};
  for (const [f, v] of Object.entries(flat)) { const [n, ev] = f.split("|"); (out[n] = out[n] || { view: 0, web: 0, call: 0, ai: 0, lead: 0 })[ev] = v; }
  return out;
}
async function pushItem(key, obj) {
  const v = JSON.stringify({ ...obj, at: new Date().toISOString() });
  if (UP_URL && UP_TOKEN) { try { await up(["RPUSH", key, v]); return; } catch (e) { console.error("store", e.message); } }
  (mem[key] = mem[key] || []).push(v);
}
async function getItems(key) {
  let a = [];
  if (UP_URL && UP_TOKEN) { try { a = (await up(["LRANGE", key, 0, -1])) || []; } catch (e) { console.error("store", e.message); } }
  else a = mem[key] || [];
  return a.map((x) => { try { return JSON.parse(x); } catch { return null; } }).filter(Boolean).reverse();
}
const clean = (x, n = 300) => String(x ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);
// Paid mentions must be disclosed: add "(sponsored)" after the first mention of each Pro name if the AI left it out
const reEsc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function disclose(text, names) {
  let t = String(text);
  for (const n of names) {
    const re = new RegExp(reEsc(n) + "(?!\\s*\\(sponsored)", "i");
    if (new RegExp(reEsc(n), "i").test(t) && !new RegExp(reEsc(n) + "\\s*\\(sponsored", "i").test(t)) t = t.replace(re, (m) => m + " (sponsored)");
  }
  return t;
}
const escH = (x) => String(x).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
async function reportPage(m) {
  const st = await stats(m), list = await listings();
  const names = [...new Set([...list.map((b) => b.n), ...Object.keys(st)])];
  const rows = names.map((n) => { const s = st[n] || { view: 0, web: 0, call: 0, ai: 0, lead: 0 }; const b = list.find((x) => x.n === n) || {};
    return `<tr><td>${escH(n)}</td><td>${b.pro ? "Pro" : b.f ? "Featured" : "Basic"}</td><td>${s.view}</td><td>${s.web}</td><td>${s.call}</td><td>${s.lead || 0}</td><td>${s.ai}</td><td><b>${s.web + s.call + (s.lead || 0)}</b></td></tr>`; }).join("");
  const leads = await getItems(`leads:${m}`), enq = await getItems(`enq:${m}`);
  const lrows = leads.map((x) => `<tr><td>${escH(x.at.slice(0, 16).replace("T", " "))}</td><td>${escH(x.biz)}</td><td>${escH(x.name)}</td><td>${escH(x.contact)}</td><td>${escH(x.loc)}</td><td>${escH(x.msg)}</td></tr>`).join("") || `<tr><td colspan="6">No quote requests yet.</td></tr>`;
  const erows = enq.map((x) => `<tr><td>${escH(x.at.slice(0, 16).replace("T", " "))}</td><td>${escH(x.name)}</td><td>${escH(x.cat)}</td><td>${escH(x.plan)}</td><td>${escH(x.area)}</td><td>${escH(x.contact)}</td></tr>`).join("") || `<tr><td colspan="6">No businesses have asked yet.</td></tr>`;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SolveFirst leads report ${escH(m)}</title>
<style>body{font:16px/1.5 system-ui,sans-serif;margin:24px;color:#13242e}table{border-collapse:collapse;width:100%;max-width:1100px;margin-bottom:28px}h2{margin-top:32px}td,th{border-bottom:1px solid #ddd;padding:8px;text-align:left}th{background:#bfe3ee}p{max-width:900px}</style></head><body>
<h1>SolveFirst leads report: ${escH(m)}</h1>
<p>Shown = times the listing appeared under an answer. Website and Calls = taps by customers. AI mentions = times the AI named the business in an answer.${UP_URL ? "" : " <b>Note:</b> permanent storage is not set up, so these numbers reset when the server restarts."}</p>
<table><tr><th>Business</th><th>Plan</th><th>Shown</th><th>Website taps</th><th>Calls</th><th>Quote requests</th><th>AI mentions</th><th>Leads</th></tr>${rows}</table>
<h2>Quote requests (pass these to the business)</h2>
<table><tr><th>When (UTC)</th><th>For</th><th>Customer</th><th>Contact</th><th>Area</th><th>Job</th></tr>${lrows}</table>
<h2>Businesses asking for a spot (call them back)</h2>
<table><tr><th>When (UTC)</th><th>Business</th><th>Category</th><th>Plan</th><th>Area</th><th>Contact</th></tr>${erows}</table>
<p>Other months: add &amp;m=YYYY-MM to the address.</p></body></html>`;
}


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
  const sp = await sponsorFor(mode, loc);
  const system = `You are SolveFirst, a practical problem solver for ${who[mode]}. Location: ${String(loc).slice(0, 80) || "unknown"}.
You are continuing a conversation about the user's problem. Brainstorm with them until it is solved: answer their follow-up directly, adapt the plan to new details, offer cheaper or faster options, and ask one short question if a key detail is missing.
${sp.text}For medical, legal or financial questions give practical general guidance and say when to see a professional; if anyone is in danger, tell them to call 000 (in Australia) or their local emergency number first. Reply in the same language as the user. Plain text, short paragraphs or a few lines starting with "- ". Under 180 words. Be specific to their location. Never invent news or facts.`;
  const reply = await complete([{ role: "system", content: system }, ...msgs]);
  for (const n of sp.names) if (reply.toLowerCase().includes(n.toLowerCase())) bump(n, "ai");
  return { reply: disclose(reply.trim(), sp.names) };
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
  const sp = await sponsorFor(mode, loc);
  const prompt = `You are SolveFirst, a practical problem solver for ${who[mode]}. Location: ${loc || "unknown"}.
Problem or topic: """${q}"""${extra}
${sp.text}For medical, legal or financial questions give practical general guidance and say when to see a doctor, lawyer or adviser; if anyone is in danger, tell them to call 000 (in Australia) or their local emergency number first. Reply in the same language as the problem. Give real, specific, doable advice for that location: name real platforms, programs and typical local prices. No fluff. Never invent news.
Return ONLY JSON: {"summary":"one sentence diagnosis","steps":["5 to 7 concrete steps, one sentence each"],"cost":"realistic cost or time","avoid":"biggest mistake to avoid","today":"one thing to do in the next hour"}`;
  const plan = await llm(prompt);
  const all = JSON.stringify(plan).toLowerCase();
  for (const n of sp.names) if (all.includes(n.toLowerCase())) bump(n, "ai");
  for (const k of ["summary", "steps", "cost", "avoid", "today"]) {
    if (Array.isArray(plan[k])) plan[k] = plan[k].map((x) => { const y = disclose(x, sp.names); return y; });
    else if (typeof plan[k] === "string") plan[k] = disclose(plan[k], sp.names);
  }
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
      const list = (await listings()).map(({ m, ...b }) => b);
      return send(res, 200, list.sort((a, b) => ((b.pro | 0) * 2 + (b.f | 0)) - ((a.pro | 0) * 2 + (a.f | 0))));
    }
    if (req.method === "POST" && req.url === "/api/track") {
      let body = ""; for await (const c of req) { body += c; if (body.length > 4000) break; }
      const { ev, names } = JSON.parse(body || "{}");
      if (Array.isArray(names)) for (const n of names.slice(0, 20)) await bump(n, ev);
      return send(res, 200, { ok: true });
    }
    if (req.method === "POST" && (req.url === "/api/lead" || req.url === "/api/enquiry")) {
      if (!allowed(ip)) return send(res, 429, { error: "Too many requests. Try again in an hour." });
      let body = ""; for await (const c of req) { body += c; if (body.length > 6000) break; }
      const d = JSON.parse(body || "{}");
      if (d.website) return send(res, 200, { ok: true }); // spam trap
      if (req.url === "/api/lead") {
        const list = await listings();
        const b = list.find((x) => x.n === d.biz && (x.f || x.pro));
        if (!b || !clean(d.name, 80) || !clean(d.contact, 120)) return send(res, 400, { error: "Please add your name and a phone or email." });
        await pushItem(`leads:${month()}`, { biz: b.n, name: clean(d.name, 80), contact: clean(d.contact, 120), loc: clean(d.loc, 80), msg: clean(d.msg, 600) });
        await bump(b.n, "lead");
        return send(res, 200, { ok: true });
      }
      if (!clean(d.name, 80) || !clean(d.contact, 120)) return send(res, 400, { error: "Please add your business name and a phone or email." });
      const plan = ["Basic", "Featured", "Pro"].includes(d.plan) ? d.plan : "Featured";
      await pushItem(`enq:${month()}`, { name: clean(d.name, 80), cat: clean(d.cat, 40), plan, area: clean(d.area, 120), contact: clean(d.contact, 120) });
      const pay = plan === "Pro" ? PAY_PRO : plan === "Featured" ? PAY_FEATURED : "";
      return send(res, 200, { ok: true, pay: /^https:\/\//.test(pay) ? pay : "" });
    }
    if (req.url.startsWith("/report")) {
      const u = new URL(req.url, "http://x");
      if (!REPORT_KEY || u.searchParams.get("key") !== REPORT_KEY) return send(res, 403, "Report is locked. Set REPORT_KEY in your host and open /report?key=YOUR_KEY", "text/plain");
      const m = /^\d{4}-\d{2}$/.test(u.searchParams.get("m") || "") ? u.searchParams.get("m") : month();
      return send(res, 200, await reportPage(m), "text/html; charset=utf-8");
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
