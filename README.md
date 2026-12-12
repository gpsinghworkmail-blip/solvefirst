# SolveFirst

Open-source AI problem solver. Anyone, anywhere, in any language, can type a problem and get a real step-by-step plan:

- **Job search**: how to land the job, with real platforms and programs for your city
- **Business problem**: pricing, quiet trade, customers ghosting, cash flow
- **Home & trade job**: what's wrong, what it costs, what to avoid
- **Follow-up chat**: reply under any plan to keep brainstorming until it is solved
- **News: what it means for me**: live headlines (Google News) turned into plain advice, with source links

Below every plan, **local businesses who can help** are shown, with **Featured (paid) listings first**. That's the earning model.

Runs on **open models** (Llama, Qwen, Mistral and others) through any OpenAI-compatible API. No dependencies, one file of server code.

## Run it locally

Needs Node 18 or newer.

```bash
cp .env.example .env        # then add your key
export $(cat .env | xargs)  # or set the variables in your host's dashboard
node server.js
```

Open http://localhost:3000

### Free or near-free AI options
| Option | Cost | Set |
|---|---|---|
| OpenRouter | Free models available, paid ones from cents per 1,000 answers | `LLM_BASE_URL=https://openrouter.ai/api/v1` |
| Groq | Free tier, very fast | `LLM_BASE_URL=https://api.groq.com/openai/v1` `LLM_MODEL=openai/gpt-oss-120b` |
| Ollama on your own computer | $0, fully offline | `LLM_BASE_URL=http://localhost:11434/v1` `LLM_MODEL=llama3.1` |

Model names change. Check your provider's model list and set `LLM_MODEL` to match.

## Put it online for the world (free)

1. Push this folder to a GitHub repo (public = open source).
2. On **Render.com**: New → Web Service → pick the repo. Start command `node server.js`.
3. Add `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL` under Environment.
4. Point a domain at it (e.g. solvefirst.com.au) when you're ready.

`RATE_LIMIT_PER_HOUR` (default 20) stops one person draining your AI credits.

## Adding paying businesses

Edit `listings.json`. Each business:

| Field | Meaning |
|---|---|
| `n` | Business name |
| `c` | Tab: any, job, biz, home, food, beauty, travel |
| `d` | Short description shown on the card |
| `a` | Area label shown on the card, e.g. Liverpool |
| `areas` | Suburbs/regions served, e.g. `["Liverpool","Parramatta"]`. The card ranks first and the AI recommends them only to people in those areas. `["Sydney"]` matches any NSW location; `["Australia"]` or `[]` = everywhere |
| `p` | Phone number, shows a **Call** button |
| `u` | Website, shows a **Visit** button |
| `f: 1` | **Featured**: shown first on its tab |
| `pro: 1` | **Pro**: shown above Featured, and the AI names it inside answers when it fits |
| `m` | Pro only: what the AI should say about them (hidden from the public) |
| `col` / `acc` / `tl` | Preview colours and tagline |

| Plan | Price | What they get |
|---|---|---|
| Basic | Free | Listed in their category |
| Featured | $25/week | Top of their category, Call and Website buttons, shown beside matching AI plans |
| Pro | $79/week + $49 setup | Above Featured, named by the AI in answers, monthly leads report |

## Quote requests and new businesses

- Featured and Pro cards have a **Get a quote** button. Customer requests are saved and appear in the report, so you can pass them on (or charge per lead).
- The **Request a spot** form saves business enquiries to the report.
- Optional: add `PAYMENT_LINK_FEATURED` and `PAYMENT_LINK_PRO` (e.g. Stripe Payment Links). After a business requests a spot, they get a "pay now to start" link.

## Leads report

Every listing counts **Shown**, **Website taps**, **Calls**, **Quote requests** and **AI mentions**, per month. The report also lists every quote request and every business asking for a spot.

1. In your host, add `REPORT_KEY` = any long password you choose.
2. Open `/report?key=YOUR_KEY` (add `&m=2026-12` for another month). Screenshot a business's row and send it to them each month.

Stats are kept in memory and reset when a free server restarts. To keep them permanently for free, create a Redis database at upstash.com and add `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`.

## Licence

MIT. Free to use, copy, change and sell.
