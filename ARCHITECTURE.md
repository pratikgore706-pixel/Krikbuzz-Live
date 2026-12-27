# Architecture

One rule holds everything together: **a ball is saved first and sent second.** A crash can never lose a ball that fans have already seen, and any fan can ask for what they missed by its number.

The reasons behind smaller choices are in [docs/HOW-IT-WORKS.md](docs/HOW-IT-WORKS.md). Hosting is in [docs/DEPLOY.md](docs/DEPLOY.md).

## Diagram

```mermaid
flowchart TB
  subgraph Fan["Fan's phone or computer (web/)"]
    UI["Match screen, 3D ground, chat, predictions, Ask"]
    ENG1["Cricket rules (shared/engine.ts)"]
    SW["Offline scorecard and alerts"]
  end
  subgraph Server["Node server (server/)"]
    API["REST API: app.ts"]
    HUB["WebSocket hub: hub.ts"]
    SIM["Match simulator: simulator.ts"]
    ENG2["Cricket rules (shared/engine.ts)"]
    AI["AI: commentator, ask, moderation, summary, grounding"]
  end
  BUS{{"Event bus: memory, or Redis with 2+ servers"}}
  DB[("Postgres")]
  LLM["Gemini, then Groq"]

  SIM -->|"1. save the ball"| DB
  SIM -->|"2. announce it"| BUS
  SIM --- ENG2
  BUS --> HUB
  HUB -->|"ball, chat, points"| UI
  UI -->|"login, predict, chat, ask"| API
  API --> DB
  API --> AI
  BUS -.->|"on the side"| AI
  AI <--> LLM
  AI -.->|"checked line"| BUS
  UI --- ENG1
  UI --- SW
```

The same code for the rules of cricket runs on the server and in the browser, so the two cannot disagree about a score.

### One ball

```mermaid
sequenceDiagram
  participant S as Simulator
  participant D as Postgres
  participant B as Event bus
  participant H as Hub
  participant F as Every fan
  participant A as AI
  S->>D: lock the match row, insert ball 58, score the over if it ended
  D-->>S: saved
  S->>B: ball 58
  B->>H: ball 58
  H->>F: {"type":"ball","seq":58,...}
  B-->>A: ball 58
  A-->>F: a better commentary line, a moment later
```

### A fan who reconnects

```mermaid
sequenceDiagram
  participant F as Fan
  participant H as Hub
  participant D as Postgres
  F->>H: /ws?matchId=demo&since=42
  Note over H: new balls for this fan are held
  H->>D: balls after 42, if memory does not reach back that far
  H->>F: 43, 44, 45 ... in order
  H->>F: the held balls, none twice, then "synced"
  H->>F: live again
```

If a ball is overdue on an open connection, the app also asks for it with an ordinary request and shows whichever copy comes first.

## Data model

The tables are created by the server at start, in `server/db.ts`.

```mermaid
erDiagram
  users ||--o{ predictions : makes
  users ||--o{ chat : writes
  matches ||--o{ games : "plays, one after another"
  matches ||--o{ balls : has
  matches ||--o{ predictions : "are about"
  matches ||--o{ chat : has
  matches ||--o{ summaries : has
  matches ||--o{ push_subs : alerts
  users {
    text id PK
    text email UK
    text name
    text password_hash "scrypt"
    text role "fan or admin"
  }
  matches {
    text id PK "demo"
    text status
    int last_seq "number of the newest ball"
    int game
    int innings
    int over_no
  }
  games {
    text match_id PK
    int game PK
    jsonb meta "teams, players, toss, ground"
    jsonb result
  }
  balls {
    text match_id PK
    int seq PK "goes up by one, never repeats"
    int game
    int innings
    int over_no
    jsonb data "the whole delivery"
    jsonb commentary
  }
  predictions {
    text id PK
    text user_id FK
    text match_id FK
    int game
    int innings
    int over_no
    text bucket "0-5, 6-10 or 11+"
    int points "10, 3 or 0"
    boolean void "over was never bowled"
  }
  chat {
    int id PK
    text match_id FK
    text user_id FK
    text text
  }
  summaries {
    text match_id PK
    int game PK
    int innings PK
    jsonb data "three highlights"
  }
  push_subs {
    text endpoint PK
    text match_id
    jsonb sub
  }
```

Two small tables more: `settings` (server keys made at first start) and `leases` (which server runs the simulator).

What the database itself guarantees:

| Promise | How |
|---|---|
| No ball number twice, none skipped | `(match_id, seq)` is the key, and a ball is saved only if the match is still at `seq - 1` |
| One prediction per fan per over | `UNIQUE (user_id, match_id, game, innings, over_no)` |
| No prediction after the over starts | Saving a ball and saving a prediction both wait for the same match row |
| Points and the last ball of an over agree | Both are written in one transaction |

The match `demo` never ends. It plays one game after another, and `seq` keeps counting across them.

## Trade-offs

| We chose | Instead of | What it gives | What it costs |
|---|---|---|---|
| Save, then send | Send at once, save later | A crash loses nothing a fan has seen | A few milliseconds on each ball, and a slow database slows the match |
| Postgres row lock for predictions | A clock or a Redis flag | An exact cut-off: a guess is before the first ball or refused | Guesses for one match queue for one row. It is the first part to redesign for a huge crowd |
| Whole ball stored as JSON | A column for every detail | The replay is exactly what was sent, and new details need no migration | Counting across many matches in SQL is harder |
| Rules shared by server and browser | Server sends finished scorecards | Rewind, What if? and the offline scorecard need no extra server work | The phone does more work |
| Plain WebSocket | Socket.IO | The exact `/ws` contract, small messages, any client works | We wrote reconnecting, replay and heartbeats ourselves |
| Our code counts, the AI words it | Let the AI read the match | A number in an answer always comes from stored balls | It can only answer kinds of question we prepared (37 lookups) |
| Commentary after the ball | Wait for the AI | A slow AI never delays a ball | A built-in line shows first, and the AI line replaces it a moment later |
| Stricter chat checks when the AI is down | Let everything through | Abuse stays out | Some friendly messages have to wait |
| Embedded Postgres on a laptop | Ask for a database first | `npm install`, `npm start`, nothing else | Only one server can use it, so two servers need real Postgres |
| One server on the live link | Two with Redis | Simpler and cheaper, and enough for the test load | A deploy or crash means a short reconnect. Two servers are tested on every push, not on the live link |
| Balls kept for 120 games, about a day | Keep all | The database stays small | Older matches cannot be reopened |

## Security in short

- Passwords are hashed with scrypt. Login gives a signed token for 30 days. The role is read from the database on every request, so a changed token or a role sent by the client does nothing.
- Everything that arrives is checked for shape and size, and every SQL value is a parameter.
- Limits on sign-up, login, chat, predictions, questions and messages on the live line.
- The browser may run only our own files. Other sites may call the API, but there are no cookies, so a fan's login cannot be borrowed.

## Scaling and what breaks first

With `REDIS_URL` set, several servers share one match: every server gets every event, and one of them bowls, holding a 6-second lease in the database. If it dies, another continues from the last saved ball after up to about 8 seconds.

At 100,000 fans, open connections run out first, then sending one ball to everyone at once. [docs/HOW-IT-WORKS.md](docs/HOW-IT-WORKS.md#what-breaks-first-at-100000-fans) goes through each step.
