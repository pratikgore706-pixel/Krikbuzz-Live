# Putting it online

It is one Docker container plus a Postgres database. It must never sleep, because a sleeping server bowls no balls.

What it uses, measured on 25 December 2026 with a ball every 2.6 seconds and no AI key: about 130 MB of memory, 2% of one processor core, and about 0.4 MB of database for each game it keeps, so about 50 MB for the 120 games of a day. With the app held to a tenth of a core, 50 fans still got every ball, at most 0.1 seconds after it was bowled.

## Railway (first choice)

1. On railway.com choose **New Project, Deploy from GitHub repo**, and pick this repository. Railway finds the `Dockerfile` by itself.
2. In the same project choose **New, Database, PostgreSQL**.
3. Open the app's **Variables** and add:
   - `DATABASE_URL` = `${{Postgres.DATABASE_URL}}` (typed exactly like this; "Postgres" is the database's name on the screen)
   - `JWT_SECRET` = any long random text
   - `ADMIN_EMAIL` and `ADMIN_PASSWORD` = the login that can control the match
   - `GEMINI_API_KEY` = your key, and `GROQ_API_KEY` as a second service if you have one
4. In **Settings**: under Networking choose **Generate Domain** (if it asks for a port, use 8080), set the region to Singapore for both the app and the database, set the healthcheck path to `/api/health`, and leave **Serverless** off, because that is what lets it sleep.
5. Test the live link: `npm run load -- https://your-link.up.railway.app 50 40`

Measured on 25 December 2026 on Railway in Singapore, from a laptop in India with a 466 ms round trip: 50 fans missed no ball, each ball arrived within 0.7 seconds of being bowled, and all 50 got their missed balls back after 8 seconds away.

The trial is $5 for 30 days, whichever ends first, and then everything stops. Move to the Hobby plan before that day. If the AI never answers, check that Railway has verified your GitHub account: until then it limits calls to the outside.

## Render with Supabase (free backup)

1. On supabase.com make a project in Singapore. Under **Connect**, copy the **Session pooler** address and put your database password in it.
2. On render.com choose **New, Blueprint**, and pick the repository. Paste that address as `DATABASE_URL` and fill in the other boxes.
3. Free servers sleep after 15 quiet minutes and take about a minute to wake. Set a free uptime checker to open `https://your-link.onrender.com/api/health` every 5 minutes.

The free plan allows 5 GB of data out a month. Saving every ball to Supabase uses roughly 2 GB of that, by our estimate.

## Anywhere else

Any host that runs a Dockerfile and allows WebSockets will do. Set `DATABASE_URL`, `JWT_SECRET`, `ADMIN_EMAIL` and `ADMIN_PASSWORD`. Choose a region near your fans: Mumbai or Singapore.

## Two servers

Set the same `DATABASE_URL`, `REDIS_URL` and `JWT_SECRET` on both. To try it on your own machine, use `docker compose up --build` (see `compose.yaml`).

## AI budget

A ball every 2.6 seconds is about 33,000 balls a day. The AI is called only while someone is watching, but a free AI plan can still run out. To make free plans last:

- Google counts free calls per model, so one Gemini key is used for four: `gemini-3.5-flash-lite` answers fans, `gemini-3.1-flash-lite` writes the commentary, and two Gemma models, slower but with far more free calls, take over the commentary when it runs out.
- Commentary is asked for every 5 seconds, a few balls at a time (`LLM_COMMENTARY_BATCH_MS`). When nobody new has arrived for 3 minutes, every 15.
- The Gemini model that answers fans never writes commentary. Groq, the backup for fans, helps with commentary at most 30 times a day and only while more than half of its own day is left.
- Balls are gathered into one call, and nothing is spent while nobody is watching. The first fan to arrive gets AI lines on the last few balls too.
- With a `GROQ_API_KEY` too, Groq takes over whenever Gemini is busy, down or out of calls.
- With nothing left, built-in commentary, our own computed answers and the abuse word list carry on. Nothing breaks.

`LLM_DAILY_LIMIT` is the safety stop if billing is on. `/api/status` shows which model is answering, which is resting, and why.

## Wicket alerts

These need https, which hosts give you. On iPhone, the fan must first add the app to the Home Screen.
