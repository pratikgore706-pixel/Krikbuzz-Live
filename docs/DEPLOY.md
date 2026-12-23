# Putting it online

It is one Docker container plus a Postgres database. It must never sleep, because a sleeping server bowls no balls.

## Render

1. Push this folder to a GitHub repository.
2. On render.com choose **New, Blueprint**, and pick the repository. `render.yaml` sets up the server and the database.
3. Fill in `ADMIN_EMAIL`, `ADMIN_PASSWORD` and `GEMINI_API_KEY` when asked.
4. Test the live link: `npm run load -- https://your-link.onrender.com 50 40`

Two things to know. The blueprint uses the paid Starter plan for the server, because free ones sleep after 15 quiet minutes. The free database is deleted 30 days after it is made (plus a grace period), so upgrade it if judging runs longer.

## Anywhere else

Any host that runs a Dockerfile and allows WebSockets will do. Set `DATABASE_URL`, `JWT_SECRET`, `ADMIN_EMAIL` and `ADMIN_PASSWORD`. Choose a region near your fans: Mumbai or Singapore.

## Two servers

Set the same `DATABASE_URL`, `REDIS_URL` and `JWT_SECRET` on both. To try it on your own machine, use `docker compose up --build` (see `compose.yaml`).

## AI budget

A ball every 2.6 seconds is about 33,000 balls a day. Free AI plans allow far fewer calls than that. Use a key with billing on, and keep `LLM_DAILY_LIMIT` as the safety stop. On a free plan set `LLM_COMMENTARY_BATCH_MS=15000`. When the limit is reached, built-in commentary takes over and nothing breaks.

## Wicket alerts

These need https, which hosts give you. On iPhone, the fan must first add the app to the Home Screen.
