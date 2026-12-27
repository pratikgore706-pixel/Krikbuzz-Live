# Krikbuzz Live

[![checks](https://github.com/pratikgore706-pixel/Krikbuzz-Live/actions/workflows/ci.yml/badge.svg)](https://github.com/pratikgore706-pixel/Krikbuzz-Live/actions/workflows/ci.yml)

**Live:** https://app-production-798b4d07.up.railway.app

**Documentation:** [read the project document](https://drive.google.com/file/d/1T-Vu89pGO7yVmzlOGVpHPECxu840aGx4/view?usp=sharing)

**Video:** [watch the project video](https://youtu.be/DOpRCXWpE-0)

**Jump to:** [Setup](#setup) · [Test logins](#test-logins) · [Feature status](#feature-status) · [AI usage log](#ai-usage-log) · [ARCHITECTURE.md](ARCHITECTURE.md)

A live cricket match centre where every ball is played out in 3D, nothing is missed when your network drops, and the AI has to prove its numbers.

![The front page, scrolled from top to bottom: a wet leather ball in the dark, floodlights, a bounce, a bat, and then the ball comes through the screen and the broken glass stops in the air beside the live score](docs/img/front.webp)

![Four moments of the front page: a wet leather ball in the dark, the floodlights coming on behind it, the bounce with its real speed in huge letters, and the bat](docs/img/story.jpg)

*The front page is one ball in very slow motion, and your scroll is the clock. The lights come on, it bounces, it is hit, and it comes straight through your screen. Then time stops. Scroll up and the glass puts itself back together. The speed is that of the newest real ball, and the boards show the real score.*

![The match screen: a 3D ground, under it the score with the 3D batter on one side and the bowler on the other, their figures and the win chance, and beside it the latest ball, a prediction and the commentary](docs/img/match.jpg)

![Batting yourself: the camera is behind the batter and a thin yellow ring closes on the spot where the ball arrives](docs/img/bat.jpg)

*Your turn. The same six balls the real batter just faced, on the same ground. The live score keeps going underneath.*

![The match rewound to over 17.1: a bar with a slider marking every wicket and six, and the scoreboard as it stood at that ball](docs/img/rewind.jpg)

*The match rewound 8 balls. The score, players, win chance and commentary all show that moment, while the live game goes on behind it.*

![The matches page: a search box, the live match, the finished ones with both scores and the result, and beside them the points table and the fans who are best at calling overs](docs/img/matches.jpg)

*Every finished match stays for about a day, and opens again ball by ball.*

![Four phone screens: the front page, the match, a locked prediction, and Ask AI saying hello and answering with tappable numbers](docs/img/phone.jpg)

## Try it in two minutes

1. Open the [live link](https://app-production-798b4d07.up.railway.app) and press **Watch the live match**. A short guide opens by itself and explains each part and each button while the match goes on. **Not now** closes it, and **Guide** at the top opens it again.
2. Press **Rewind** on the ground and drag the slider. Then press **Back to live**.
3. Press **You bat** on the ground, and tap when the ring closes on the ball.
4. Open **Predict and leaderboard**, pick a range for a coming over, and choose **Play as a guest**. No form to fill in. Then watch your call ball by ball, get your points on the screen when the over ends, and find yourself on the leaderboard.
5. Press **Live** at the top of the ground to see the delay and that no ball is missing. There, press **Cut my network**, wait a few balls, and come back. Every ball you missed is there, in order, with the story.
6. Press **Ask AI**, say hello, then type "What is the score?". Tap a number in the answer to see the balls it was counted from. Then ask who won the 2011 World Cup, and watch it refuse to guess.
7. Press **Matches** at the top to see the points table, search for a team, and open a finished match. **Play from the first ball** hides the result until you get there, and **Live** at the top brings you back.

## Test results

GitHub repeats the tests, the browser visit and a 50-fan run on every change. The badge at the top shows the latest run.

| What was tested | Result |
|---|---|
| 50 fans at once on the live link for 15 minutes, AI on | 374 balls, none missed, none twice. Typical delay 0.15 seconds, 999 of 1,000 deliveries under 0.4, slowest 1.0. Never more than 2.8 seconds between balls |
| 300 fans at once on the live link for 5 minutes, twice | 73,200 deliveries, none over 1 second. Slowest 0.93, 999 of 1,000 under 0.4 |
| Lines that failed by themselves in those 15 minutes | 11. Each fan came back and caught up. Most likely the network in between: on one computer, with no internet involved, none failed in 4.5 minutes |
| Those 50 fans cut off for 8 seconds | 50 of 50 got every missed ball back, in order, none twice |
| The same 50 fans across two servers sharing Redis | Checked by GitHub on every push. The live link itself runs one server |
| 12 network drops in a row | No ball lost or repeated |
| 40 fans dropping off at random moments, 200 or more drops in all | Every fan ends with the same 160 balls the server has |
| 1,000 random matches counted again by a second scorer that shares no code with the engine | Every batter, bowler, over, winner and margin agrees. So do six kinds of Ask answers at 1,500 random moments |
| Forged logins, broken requests, rubbish on the live line | Refused with a clear message. The match goes on |
| Someone hammering the login, predictions, chat or the live line | Slowed down with a 429, or hung up on. The match goes on for everyone else |
| 200 plain connections, 400 sign-ups, 480 log-ins and 400 predictions from one address within a minute | All accepted. Balls still arrived within 0.03 seconds on the same machine |
| What the browser may run | Only our own files. No other site can put the app in a frame. Any site may call the API, but only with a login token of its own: we use no cookies, so a fan's login cannot be borrowed |
| Chat with the AI switched off | A stricter check takes over: a message said to someone passes only when all its words are everyday, friendly ones. It stopped 527 of 598 insults written by strangers (the old list: 89). The price is that about 1 in 4 friendly messages to someone also has to wait, with a polite note |
| Rules of cricket, predictions, chat, AI guardrails, API and all of the above | 315 tests pass |
| A fan's visit in a real browser, on a phone, a small laptop and a computer | 65 tests pass: the loading screen, the guided tour, finding a match, switching between live and matches, the front page film, sign-up and login, guest, predict and points, chat and its limits, network drop, proof, rewind, finished matches, cheering, batting |
| AI made to invent a number or a player | Answer thrown away, the counted one shown instead |
| First AI service busy or down | The second one answers by itself |
| First visit on a slow phone network (1.6 Mbit/s), measured before and after | Something to look at after 0.2 seconds instead of 1.2. The live score after 1.5 seconds, as before |
| Accessibility scan (axe), day and night, phone and computer | No problems found on any settled screen |

The live link was measured on 26 December 2026. A first 15 minute run that day did not pass: one wait between balls was 3.08 seconds and one ball took 1.3 seconds to reach one fan. Balls now come every 2.4 seconds instead of 2.6, and the run above is the one after that change. Repeat it with `npm run load`.

Later that day a short run had 1 delivery of 600 at 1.05 seconds. With 300 fans, 2 of 36,600 took over a second, often for several fans on the same ball, which looks like packets lost on the way. The server now sends two tiny pings right behind each ball, so a lost packet is noticed and sent again sooner. After that, 2 of 73,200 deliveries took over 0.7 seconds, against 8 of 36,600 before. This is one afternoon on one network, so a late ball can still happen.

On 27 December, 50 fans in three runs: 6 of 21,100 deliveries took over a second, the slowest 3.5 seconds for one fan, and no ball was missed. With a copy of the app and the 50 fans on one machine, the slowest took 4 milliseconds, so the waits look like trouble on the way, not in the app. Two more pings now follow each ball. In the run after that, 99.9% of deliveries arrived within 0.26 seconds. A later run had 1 of 3,700 deliveries at 1.06 seconds. In the next, none of 3,698 took over a second. The afternoon version was run twice: 1 of 3,700 deliveries took 1.03 seconds, then none did and the slowest was 0.27. The evening version was run three times, for 3 minutes each: 8 of 11,100 deliveries took over a second, the slowest 1.35, and the typical one took 0.15. On one machine, with no internet in between, its slowest was 3 milliseconds. No ball was missed in any of these runs.

Each late ball was one fan's connection stalling while others already had the ball. So the app now fetches an overdue ball over a second connection, and shows whichever copy comes first. With that, 50 fans were timed from two places, one of them a GitHub machine: 11,150 deliveries, none over a second, the slowest 0.73, none missed. It needed the second way for 8 of them. The load test does the same as the app, and prints what the live line alone did as a separate line. A plain script that only listens to the live line has no second way. Timed like that, from the same two places, 2 of 26,700 deliveries took over a second, the slowest 1.17, and none was missed.

## Setup

You need [Node.js](https://nodejs.org) 22.12 or newer. Nothing else: the database is built in.

```
npm install
npm start
```

Open http://localhost:8080. A match is already on. The admin login is printed in the window.

To switch the AI on, copy `.env.example` to `.env`, add one key (Gemini, Groq or OpenRouter), and run `npm run check:ai`. Without a key everything still works: commentary comes from built-in lines and answers are computed and shown as they are.

[`.env.example`](.env.example) lists every setting with a line on what it is for. None is needed on a laptop.

## Test logins

No login is needed to watch, or to ask the AI.

| Who | How | What they can do |
|---|---|---|
| Fan | `fan@krikbuzz.example` with password `HowzatDemo2026` | Predict, chat, earn points. Works on the live link and on your own copy |
| Your own fan | Press **Play as a guest** (one tap, no form), or sign up with any email | The same, with your own name and points |
| Admin, on your own copy | Printed in the window when you run `npm start` | Control the match: bowl any ball at once, such as a six, a wicket or a wide |
| Admin, on the live link | `admin@krikbuzz.local` with password `nVzfxi5xik4HvyfA`. Log in, open a match, press your profile icon at the top right, then **Match control** | The same, at most 20 balls a minute |

Both logins are test logins for this app only, and public on purpose. Everyone who uses the fan login shares one name and one guess per over, so a guest login is better for trying predictions. The admin login works on the match that everybody is watching, so please go easy on the wickets.

## What makes it different

| Feature | What a fan sees |
|---|---|
| The front page | One ball from the dark to broken glass, drawn live in 3D as you scroll, forwards or backwards. No video and no downloaded models. |
| The guided tour | Opens by itself on a fan's first live match, and a shorter one on the first finished match. The page under it stays alive: it asks you to press things, and notices when you do. Skip it any time, open it again from **Guide**. |
| While it loads | The name, one line about the app and a thin line that fills as each part really arrives. Then every part of the page shows its own grey shape until it is ready, so nothing jumps. |
| The latest ball | What happened, where it went and what the AI says about it, on one card. A small spark marks lines the AI wrote. |
| The ground | A 3D stadium acts out each ball from its data: the real angle, distance, catch or stump. No video. Four cameras: TV, stumps, batter and above. The big screens in the stands show the real score. |
| The score | The batter and bowler of the moment stand beside it in 3D, in their team's colours. Under them are both batters and the last two bowlers with their figures, and a tug of war for who is likely to win. Press a name to see that player's shots. On a computer, drag the line beside it to give either side more room. |
| Bat an over yourself | Face the six balls that were just bowled, slowed a little for a thumb. Tap when the ring closes. Your runs against the real ones. |
| Predict and beat the computer | Six dots count the balls left before your pick locks, and your points arrive on whatever screen you are on. Your call for this over is tracked ball by ball with its chance of coming true. The computer makes its own pick, from the overs so far, and you see who is ahead. |
| Cheer | The yellow button on the ground. One tap, and hands go up in the stands on everyone's screen. |
| Is it really live? | Tap **Live** for the delay measured on your screen, balls received, balls missing, and a button that cuts your own network. |
| Dark and light | Dark for everyone at first. The **Dark** switch in the top bar changes the app and the stadium together, and nothing else does. |
| Rewind the match | Drag back to any ball. The score, scorecard, insights and win chance go back with you, and **Ask AI** answers as of that ball. |
| Matches | One page with the live match, the recent ones and a search by team or ground, one press from anywhere. A **Live / Matches** switch at the top moves between them. The points table, with net run rate, is worked out from the finished matches. They stay for about a day: play one back from its first ball, read its scorecard or ask about it. |
| Catch me up | Come back after a drop and get "You missed 9 balls" with the story in 10 seconds. Tap **Live** and press **Cut my network** to try it. |
| AI with proof | Ask who is top scorer, or which team batted better in the powerplay. Tap any number in an answer to see the exact balls it was counted from, and show them on the ground. |
| Insights | What is worth noticing right now, each with the balls behind it and a question to ask next. Switch to **I'm new to it** for plain explanations. |
| Turning points | The balls that moved the win chance most, and how much each player changed the match. |
| What if? | Tap any ball, change it, and watch 3,000 matches play out from there on your phone. |
| Your language | Commentary in English, Hinglish, Hindi and Marathi, on screen and spoken. |
| Keep it on top | A small score window that floats over your other work (Chrome and Edge on a computer). |

![The insights screen in the dark theme: what to notice, key numbers, the win chance graph and its turning points](docs/img/insights.jpg)

## How it fits together

```mermaid
flowchart LR
  S[Match simulator] -->|1. save the ball| D[(Postgres)]
  S -->|2. announce it| B{{Event bus: memory or Redis}}
  B --> H[WebSocket hub] --> P[Every fan]
  D -->|balls missed while away| H
  B -.->|on the side, never in the way| A[AI commentary and Ask]
  A -->|numbers and names checked against the balls| B
```

- `shared/`: the rules of cricket, the simulator and the insights, used by both the server and the browser.
- `server/`: accounts, realtime, predictions, chat and AI.
- `web/`: the screens, the 3D ground (`scene.ts`) and the front page film (`film/`: the ball, the bat and dust, the glass, and the camera lens).
- `tests/`: every rule, guardrail and line of the contract.

## Feature status

| | Status | What works | Where |
|---|---|---|---|
| M1 Auth and roles | Done | Sign up, log in, one-tap guest. Scrypt passwords, signed tokens, role read from the database on every request | `server/auth.ts` |
| M2 Live feed | Done | Every ball stored with a number. Runs, wickets, overs, run rate and full scorecards, counted again by a second scorer in the tests | `shared/engine.ts` |
| M3 Realtime | Done | Every ball to every fan, missed balls replayed in order. Timings are under [Test results](#test-results), with the rare late ones | `server/hub.ts` |
| M4 Predictions | Done | Locked at the first ball, one per fan per over, 10 or 3 points, live leaderboard | `server/predictions.ts` |
| M5 Fan chat | Done | Realtime, 5 messages in 10 seconds, abuse refused with a 422 | `server/moderation.ts`, `server/limiter.ts` |
| M6 AI | Done | A line for every ball that never delays it, and Ask the match with proof and refusals. If the AI is busy or out of free calls, built-in lines and computed answers show instead | `server/commentator.ts`, `server/ask.ts`, `server/grounding.ts` |
| M7 Product quality | Done | Phone first, loading, empty, error and offline states, keyboard and screen reader basics | `web/src` |
| G1 Two servers with Redis | Built and tested, not used on the live link | GitHub runs two servers with real Redis and 50 fans on every push. **The live link runs one server** | `server/bus.ts`, `server/simulator.ts`, `compose.yaml` |
| G2 Innings summary | Done | A summary with 3 highlights when an innings ends | `server/summary.ts` |
| Bonus: offline scorecard | Done | Installs as an app, and the last scorecard opens without a network | `web/` |
| Bonus: wicket alerts | Built, partly tested | Checked by automatic tests, not yet on a real phone | `server/push.ts` |
| Bonus: voice questions | Built, partly tested | Uses the browser's own speech recognition, not yet tried on a real phone | `web/src` |

## Check it

```
npm test                                          every rule, guardrail and contract line
npm run build && npm run test:browser             a fan's visit in a real browser, three sizes
npm run load -- http://localhost:8080 50 40       50 fans: speed, gaps, and replay after a drop
npm run load -- http://one:8080,http://two:8080   the same, across two servers
```

To time the live link from GitHub's machines, open **Actions**, choose **50 fans on the live link** and press **Run workflow**.

## API

`POST /api/auth/signup` · `POST /api/auth/login` · `POST /api/auth/guest` · `POST /api/auth/keep` (a guest adds an email) · `GET|PATCH /api/auth/me` · `GET /api/auth/me/record` · `GET /api/matches` · `GET /api/matches/:id` · `GET /api/matches/:id/earlier` · `GET /api/matches/:id/balls?since=` · `GET /api/matches/:id/catchup?since=` · `POST|GET /api/matches/:id/predictions` · `GET /api/matches/:id/leaderboard` · `POST|GET /api/matches/:id/chat` · `POST /api/matches/:id/ask` · `POST /api/matches/:id/simulate` (admin) · `GET /api/health` · `WS /ws?matchId=&since=`

- `over` counts from 1, so the first over of an innings is over 1, in balls and in predictions.
- `ask` takes `{"question":"..."}`. Add `"at": 57` to have it answered as the match stood at ball 57.
- `simulate` takes `{"action":"ball","event":"six"}`. Events: `wicket`, `six`, `four`, `dot`, `wide`. Empty body bowls the next ball now. At most 20 a minute for each match, then 429.
- On the socket, a fan may send `{"type":"cheer"}`. One a second each is counted, and the total goes to everyone as `{"type":"cheer","count":7}`.
- Refusals: 401 not logged in, 403 not an admin, 409 locked or already predicted, 422 abusive message, 429 too fast.
- The leaderboard covers the demo match across all its games. Add `?scope=game` for the current game only.

## AI usage log

AI wrote most of this project, and I directed it. The contest allows AI and asks where it was used, so here it is.

| Tool | Used for |
|---|---|
| Claude, by Anthropic | Wrote most of the code, the tests, the design and the documents in this repository, fixed the bugs and ran the checks, under my direction |
| ChatGPT and Perplexity | Research |
| Gemini | Some images, videos and video ideas outside this repository. The pictures here are captures of the running app |
| Gemini and Groq, inside the app | Commentary, the wording of answers, innings summaries and chat checking |

**What I decided:** the direction and the four special features (catch me up, answers with proof, What if?, commentary in Indian languages), the look, the hosting, and what to keep or send back after trying each version.

| Date | What AI was used for | What was checked, changed or thrown away |
|---|---|---|
| 23 December | First version: cricket rules, simulator, live line, predictions, chat, Ask, match screen | I found the first screen cluttered and sent it back. It was rebuilt with one section at a time |
| 25 December | Hosting, new stadium and players, rewind, guest login, browser tests | A 50-fan test on the live link before going further |
| 26 December | Real AI keys, more tests, harder checks | A second scorer, sharing no code with the first, found that leg-byes to the rope were given to the batter as a four. Fixed. The chat check without AI stopped 89 of 598 insults, so it was replaced by one that stops 527 |
| 27 December, morning | A new front page | I rejected the first story page as too cartoonish. The falling ball and breaking glass replaced it |
| 27 December, afternoon | A plainer match screen | I rejected it because the cricket feel was gone. The players and team colours came back |
| 27 December, evening | Late balls, security, cleaning up | Timed from two places with 50 fans. 8 of 11,100 deliveries were late, so the app got a second way to fetch a ball |

**AI output that is never trusted as it is:**

- Every number and player name the app's AI writes is compared with the stored balls. If one is wrong, the line is thrown away and the fan sees our own sentence.
- The AI does no counting. Our code does it, and shows the balls behind each number.
- Early mistakes in the AI-written code that testing caught: a win chance that jumped by luck alone, Ask answering a different question from the one asked, and What if? sometimes helping the wrong team. All are fixed.

## Known limits

- Balls are kept for the last 120 games, about a day (`RETAIN_GAMES`), and `since=0` returns the newest 3,500. Points and predictions are kept for good. The chat shows the last 12 hours.
- The match is simulated and the teams are invented, so there is no real-world score feed.
- Spoken commentary uses the voices on the fan's own device. Some phones have no Marathi voice.
- The turn with the bat is for fun and gives no points, because it runs on the fan's own device.
- The floating score window works in Chrome and Edge on a computer only.

## Put it online

See [docs/DEPLOY.md](docs/DEPLOY.md). For the diagrams, data model and trade-offs, see [ARCHITECTURE.md](ARCHITECTURE.md). For how it works and the walkthrough questions, see [docs/HOW-IT-WORKS.md](docs/HOW-IT-WORKS.md).

All teams and players are invented. Font: Anek by Ek Type (Open Font License).
