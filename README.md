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

Edit `listings.json`. Each business: `n` name, `c` tab (job, biz, home, food, beauty, travel), `d` description, `a` area, `u` website, `f: 1` = Featured (shows first), `col`/`acc`/`tl` = preview colours and tagline.

| Tier | Price | What they get |
|---|---|---|
| Basic | Free | Listed in their category |
| Featured | $25/week | Top of their category, shown beside matching AI plans |
| Pro | $79/week + $49 setup | Named in AI answers for their suburb, monthly leads report |

## Licence

MIT. Free to use, copy, change and sell.
