# How it works, in plain words

```mermaid
flowchart LR
  S[Match simulator] -->|1. save the ball| D[(Database)]
  S -->|2. announce it| B{{Event bus<br/>memory or Redis}}
  B --> H1[Server 1] --> P1[Phones]
  B --> H2[Server 2] --> P2[Phones]
  B -.->|on the side| A[AI commentary]
  A -.->|better line, a moment later| B
```

## How does a fan who reconnects get the missed balls?

Every ball has a number (`seq`) that only goes up by one. The phone remembers the last number it saw.

1. The phone comes back and says "my last ball was 42".
2. The server starts **holding** new balls for this phone.
3. It sends 43 onwards from memory, or from the database if the gap is long.
4. It releases the held balls, skipping any number already sent.

So balls come in order, with no gap and no repeat, even if a new ball is bowled in the middle of catching up. A ball is always saved before it is announced, so a server crash cannot lose one that fans have seen. If one of our own servers misses a message from Redis, it notices the skipped number and refills itself the same way.

## What about a ball that is late?

When 50 fans were timed from two places in the world, everyone got a ball in about 0.15 seconds, but now and then one single connection stalled for a second or more while the other 49 had the ball already. The server had sent it. It was stuck on the way.

A ball comes every 2.4 seconds, so the phone knows when the next one is due. If it is a third of a second overdue, the phone also asks for it with an ordinary request, which travels on a connection of its own. Whichever comes first is shown, and the other copy is ignored because its number is already known. The server helps too: it sends four tiny pings behind each ball, so a lost packet is noticed at once.

The app also hangs up if it hears nothing for 12 seconds, because phones often do not notice a dead connection.

## How do you stop the AI from inventing stats?

The AI never does the counting.

1. **Understand.** The question is matched to one of 37 fixed lookups. Common questions are matched by rules. Unusual ones go to the AI, which may only name a lookup.
2. **Compute.** Our code counts the answer from stored balls and keeps the ball numbers.
3. **Word it.** The AI may rephrase the finished sentence.
4. **Check.** Every number and player in its wording must be in the computed facts. "47" cannot become "48", "fifty" or "४८". If the check fails, the fan sees our sentence.

If no lookup fits, the answer is a refusal. Commentary goes through the same check, plus one more: a dot ball cannot be called a six. The proof buttons use the ball numbers from step 2, so a fan can check us too.

The limit of this: the checker looks at numbers, names and big events. It cannot judge every adjective.

## What breaks first at 100,000 fans?

1. **Connections, first.** One server process should be planned for roughly 10,000 to 20,000 open sockets. This is a planning figure, not something we measured. The cure is more servers, which works today through Redis.
2. **Sending.** One ball to 100,000 phones is 100,000 sends of about 1 KB, or 100 MB in a burst every 3 seconds. The ball is turned into text once, not per fan. The next steps are a shorter message and a network edge service.
3. **The return stampede.** If a server restarts, its fans all come back together. Phones wait a random time before retrying, and replays come from memory, not the database.
4. **The prediction rush.** Guesses for one match queue for one row in the database. That keeps the lock exact, and it is the first part we would redesign: collect guesses in Redis and close the box with the ball.
5. **Chat.** Every message goes to everyone, so a busy chat multiplies. Split it into rooms.

What does not break: the AI. It sees each ball once, however many fans watch.

## Other choices

- **Locking a prediction.** Saving a ball and saving a guess both take the same row lock. So a guess is either fully before the first ball of the over, or refused. The database also refuses a second guess, even from ten taps at once.
- **Win chance.** After each ball the server plays the rest of the match 3,000 times and counts, in small slices so no fan waits. We began with 240, but then luck alone moved the number by 3 points, and ordinary balls looked like turning points. "What if?" does the same on the fan's own phone, so it costs us nothing.
- **One simulator.** Servers take turns through a 6-second lease in the database. If the leader dies, another continues from the last saved ball. We tested this by killing it. Balls pause for up to about 8 seconds during that switch.
- **Rewind.** The phone already holds every ball, and the rules of cricket are one shared piece of code. So going back is only "play balls 1 to 57 through the rules again", with no saved snapshots to keep in step. Live balls keep arriving behind it. When a rewound fan asks a question, the phone sends the ball number, and the server answers from the balls up to that one, so nothing from later can leak in.
- **The front page film.** It is not a video. One number says how far you have scrolled, and every part of the picture is worked out from that number, so scrolling up runs it all backwards. The ball, its stitches, the leather grain, the dew, the clay and the bat are all drawn by code in `web/src/film/`. The four floodlights that light the ball are the same four towers that stand in the stadium behind it. The glass is broken once, before you see it, into more than 350 pieces that fit together exactly; each piece bends the picture behind it, the way real glass does. A last step adds what a real camera adds: a soft background, a glow round bright lights and a little grain. A phone that cannot keep up gets fewer dots, and if that is not enough it gets the same moments as 13 still pictures. Someone who asked their phone for less movement sees only the last one.
- **The first second.** The loading screen is written into the page itself, so it shows before any of the app has arrived. On a slow network that took the first picture from 1.2 seconds to 0.2. While it is up, the page already asks for the match and for the parts this address needs. The scorecard, chat, insights, tour, sheets and Ask window are fetched quietly afterwards, so opening one is instant. Chat hands out older messages a page at a time as you scroll up. If a part cannot be fetched, or something breaks, the fan gets a sentence and a button, never a blank page.
- **Guests.** A guest is a real account without an email. Adding an email later keeps the same account, so points and picks stay. A guest can never be an admin.
- **Saying hello to Ask AI.** Greetings, thanks and "what can you do" are recognised by a short list of words before anything else, so they get a one-line reply with the score and cost no AI call. Everything else goes through the four steps above.
- **Fair "what if?".** Both versions of the match are played out with the same dice, so the gap between them comes from the changed ball and not from luck.
- **Cheering.** A cheer is not saved anywhere. The server counts them and sends one small total every 0.6 seconds, however loud the crowd is, and ignores more than one a second from the same fan. With two servers the totals travel through Redis like balls do.
- **You against the computer.** The computer's pick is worked out on the phone from the balls before that over, by a fixed rule. So everyone sees the same pick, and it cannot be changed afterwards.
- **Your turn with the bat.** The pace and line of each ball come from the stored ball, slowed a little. Only the hit is yours: 0.05 seconds off is a six, 0.19 is a scrambled single. The live match never pauses for it.
- **Comparing teams.** While the chase is on, the finished innings is cut to the same number of balls before we compare. 95 after 50 balls against 196 after 120 would not be fair.
- **A second AI.** With two keys set, fans' questions go to Gemini first and to Groq when Gemini is busy, down or out of free calls. Free calls are counted per model, so commentary is written by different models from the ones that answer fans. When the commentary model is slow or has used up its day, the fans' models may fill in, but only for a fixed share of their day (200 and 30 calls), so a long match can never use up the calls that fans need. `/api/status` shows which model is really answering.
- **AI cost.** While one AI call is running, new balls wait and go together in the next call. A slow or limited AI writes bigger groups, not a longer queue. With nobody watching, it is not called at all. The first fan to arrive gets AI lines on the last 8 balls as well.
- **Old balls.** The last 120 games of the endless demo are kept, about a day, and the **Matches** page lists them. One answer never carries more than the newest 3,500 balls, so an old link cannot ask for everything at once. Predictions and points are kept for good. A finished game can be opened at `/m/demo-<game>`. It only reads those balls, so it never touches the live match, and nobody can predict or chat in it.
- **Points table.** It is counted from the finished matches the page has already loaded, so nothing extra is saved. A win is 2 points and a tie is 1. Net run rate is runs per over scored minus runs per over given away, and a team that is all out counts as having used all 20 overs, as in real tournaments. The code is `shared/table.ts`.
