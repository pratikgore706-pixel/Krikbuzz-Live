# Krikbuzz Live

A live cricket match centre where every ball is played out in 3D, nothing is missed when your network drops, and the AI has to prove its numbers.

## Start it

You need [Node.js](https://nodejs.org) 22.12 or newer. Nothing else: the database is built in.

```
npm install
npm start
```

Open http://localhost:8080. A match is already on. The admin login is printed in the window.

To switch the AI on, copy `.env.example` to `.env`, add one key (Gemini, Groq or OpenRouter), and run `npm run check:ai`. Without a key everything still works: commentary comes from built-in lines and answers are computed and shown as they are.

## What makes it different

| Feature | What a fan sees |
|---|---|
| The ground | A 3D stadium acts out each ball from its data: the real angle, distance, catch or stump. No video. |
| Day-night | The first innings is in daylight. The second is under floodlights, and the whole app changes with it. |
| Catch me up | Come back after a drop and get "You missed 9 balls" with the story in 10 seconds. Open **Guide** and press **Cut my network** to try it. |
| AI with proof | Tap any number in an answer to see the exact balls it was counted from, and show them on the ground. |
| What if? | Tap any ball, change it, and watch 3,000 matches play out from there on your phone. |
| Your language | Commentary in English, Hinglish, Hindi and Marathi, on screen and spoken. |

## The brief, line by line

| | Where |
|---|---|
| M1 Auth and roles | `server/auth.ts`. scrypt passwords, signed tokens, role read from the database on every request |
| M2 Live feed | `shared/engine.ts`. One set of cricket rules, used by both server and browser |
| M3 Realtime | `server/hub.ts` |
| M4 Predictions | `server/predictions.ts`. Locked by a database row lock, unique per fan per over |
| M5 Fan chat | `server/moderation.ts`, `server/limiter.ts` |
| M6 AI | `server/commentator.ts`, `server/ask.ts`, `server/grounding.ts` |
| M7 Quality | `web/src`. Phone first, keyboard and screen reader checked, offline and error states |
| G1 Two servers | `server/bus.ts`, `server/simulator.ts`, `compose.yaml` |
| G2 Innings summary | `server/summary.ts` |
| Bonus | Wicket alerts, offline scorecard, voice questions |

## Check it

```
npm test                                          every rule, guardrail and contract line
npm run load -- http://localhost:8080 50 40       50 fans: speed, gaps, and replay after a drop
npm run load -- http://one:8080,http://two:8080   the same, across two servers
```

## API

`POST /api/auth/signup` · `POST /api/auth/login` · `GET|PATCH /api/auth/me` · `GET /api/auth/me/record` · `GET /api/matches` · `GET /api/matches/:id` · `GET /api/matches/:id/balls?since=` · `GET /api/matches/:id/catchup?since=` · `POST|GET /api/matches/:id/predictions` · `GET /api/matches/:id/leaderboard` · `POST|GET /api/matches/:id/chat` · `POST /api/matches/:id/ask` · `POST /api/matches/:id/simulate` (admin) · `GET /api/health` · `WS /ws?matchId=&since=`

- `over` counts from 1, so the first over of an innings is over 1, in balls and in predictions.
- `simulate` takes `{"action":"ball","event":"six"}`. Events: `wicket`, `six`, `four`, `dot`, `wide`. Empty body bowls the next ball now.
- Refusals: 401 not logged in, 403 not an admin, 409 locked or already predicted, 422 abusive message, 429 too fast.
- The leaderboard covers the demo match across all its games. Add `?scope=game` for the current game only.

## Put it online

See [docs/DEPLOY.md](docs/DEPLOY.md). For how it works and the walkthrough questions, see [docs/HOW-IT-WORKS.md](docs/HOW-IT-WORKS.md).

All teams and players are invented. Font: Anek by Ek Type (Open Font License).
