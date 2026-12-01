# DINK! — 3D Pickleball

A complete 3D pickleball game for desktop browsers: quick matches against the computer, career mode, eight interactive lessons, free practice, full character customization, stats and progression, and real online multiplayer (public matchmaking and private invite-code matches, 1v1 and 2v2).

## Play right now (single player)

Open `dist/dink-pickleball.html` in Chrome, Edge, Firefox or Safari. Everything except online play works from this one file. No install, no internet needed. (Fonts fall back to system fonts when offline.)

## Run the full game with online multiplayer

You need [Node.js](https://nodejs.org) 18 or newer.

```bash
npm install
npm start
```

Then open **http://localhost:3000**.

- **Friends on the same Wi-Fi:** they open `http://YOUR-COMPUTER-IP:3000` (on a Mac: System Settings → Wi-Fi → Details shows the IP).
- **Over the internet:** deploy the folder to any Node host. A `render.yaml` is included: push the folder to a GitHub repo, then on render.com choose **New → Blueprint** and pick the repo. Share the URL Render gives you. (Free Render services go to sleep when idle; the first visit can take ~30 seconds to wake. The online leaderboard is saved to the `data/` folder, which resets when a free instance restarts — set a persistent disk and the `DATA_DIR` env var if you want it to last.)
- Already running a server somewhere else? Put its URL in **Settings → Online** and the game connects there.

## Controls

| Action | Keyboard | Mouse | Gamepad |
|---|---|---|---|
| Move | WASD / arrows | | Left stick / d-pad |
| Drive (becomes a smash on high balls) / power serve | J or Space | Left click | A / RT |
| Dink, drop shot / soft serve | K | Right click | X or B |
| Lob | L | Middle click | Y |
| Slice (hold with a shot) | Shift | | Left trigger |
| Curve left / right (hold with a shot) | Q / E | | LB / RB |
| Arm your signature shot (when the meter is full) | F | | Stick click / Back |
| Emotes (between points) | 1 – 4 | | |
| Aim | Hold a direction, **or point with the mouse** (reticle on the far court) | Mouse | Stick |
| Pause | Esc / P | | Start |

All keys are rebindable in **Settings → Controls**. **Settings → Graphics → Camera distance** zooms the match camera in or out.

**How hitting works (Perfect Timing):** your swing starts when you press a shot button and connects when the ball reaches you. A ring around your player closes in as the ball approaches; press when it meets the inner ring (about a quarter second before contact) for a **PERFECT** hit — more pace, far tighter accuracy, and extra signature meter. Pressing too soon is *Early*, too close to contact is *Late*, and both cost accuracy. On serves, release the power meter inside the bright band for a perfect serve. Online, the game measures timing on your own screen so lag doesn't count against you. Hold a direction while you hit to aim (left/right for angle, back for deeper, forward for shorter). Contact quality also depends on footwork: being at about arm's length and not sprinting at contact makes shots more accurate.

**Serving:** hold Drive to fill the power meter and release inside the green band. Overcharging into red makes the serve wild. Dink hits a safe soft serve.

## Player personality

Every player — you, CPU opponents and online opponents — has an identity: a **nickname and title** (titles are earned: Dink Master, Ace Machine, Local Legend…), a **signature shot** (Rocket Drive, Feather Drop, Thunder Smash, Moonball, Banana Drive) that charges from good shots and won points, a **point celebration**, a **walkout** shown in the **player introductions** before each match, four **emotes**, and a catchphrase. Set yours in Customize → Personality, with previews on your character.

## Player model and paddle

The default player is modeled on the reference photo (light-blue polo, navy shorts, white crew socks, black shoes with green soles, short dark hair, stubble, athletic ready stance). The **Pro Carbon 3D** paddle is the supplied racket model, with its textures shrunk from 61 MB to 0.8 MB (`client/models/paddle.glb`).

**Your own 3D model:** Customize → Model imports a `.glb` (e.g. a Tripo/Meshy export). It is scaled to player height, stood upright, saved on your device, and replaces the built-in body; idle/walk/run clips in the file play automatically. Online opponents see your built-in character.

## Rules implemented

- Court is 20 × 44 ft with a 7 ft non-volley zone (kitchen); the net is 36 in at the posts and 34 in at the center.
- Underhand diagonal serve that must clear the kitchen line; lines are in, except the kitchen line on a serve.
- Two-bounce rule (the serve and the return must bounce).
- Kitchen faults for volleying while in the kitchen, including momentum carrying you in right after a volley.
- Traditional side-out scoring to 11, win by 2; doubles with server 1/2, the 0-0-2 start, partners switching sides when they score, and the full score call. Best-of-3 is available.

## Game modes

- **Quick Match:** singles or doubles vs AI (Rookie, Amateur, Pro, Legend) at three venues.
- **Career:** four 8-player knockout tournaments (Local Open → Regional Classic → National Championship → World Tour Finals). Reaching a final unlocks the next tier; titles award trophies, ranking points, XP and exclusive cosmetics. World rankings table included.
- **Ranked:** player-vs-player only, 1v1 and 2v2. Rating-based matchmaking (closest ratings first, range widens each second you wait; 2v2 teams balanced), Elo ratings, tiers from Bronze to Champion, a ranked leaderboard, and leaving counts as a loss.
- **Online:** casual public 1v1/2v2 matchmaking, private lobbies with 5-character invite codes, team slots, ready checks, chat, a host-chosen venue and CPU difficulty for empty slots, and an online Elo leaderboard. If someone disconnects mid-match the computer takes over their player.
- **Practice / Tutorial:** eight interactive lessons (movement, serving, forehand & backhand, dinking, volleys, lobs & smashes, scoring & serving rules with score-call quizzes, doubles positioning) plus free practice with a ball machine or rally-without-scoring vs AI.

## Progression

XP and levels, win/loss record, a skill rating, detailed match stats, recent matches, trophies, and unlockable hairstyles, colors, eyewear, headwear and paddle designs. Everything unlockable is cosmetic; all paddles play identically, so nothing is pay-to-win (there is nothing to buy).

## Project layout

```
shared/      Game engine used by both browser and server
  constants.js   Court dimensions, physics constants, AI difficulty levels
  physics.js     Ball flight (drag, Magnus spin), bounce with spin transfer, net, shot solver
  match.js       Rules, serving rotation, scoring, faults, shot contact, snapshots
  ai.js          Computer players (interception, positioning, shot selection)
client/      Browser game (Three.js)
  js/render/     Court & venues, procedural characters/animation, the 3D view
  js/            Menus, HUD, input, audio (all synthesized), tutorial, career, online
server/      Express + WebSocket server: lobbies, matchmaking, authoritative 60 Hz matches
scripts/     build-single.mjs creates dist/dink-pickleball.html
test/        Headless engine test and multiplayer integration test
```

**Multiplayer architecture:** the server runs the same `shared/match.js` simulation at 60 Hz and is the single source of truth for the ball, rules and score. Clients send their inputs (~30 Hz) and receive snapshots (30 Hz). They render other players and the ball with 100 ms interpolation and predict their own movement locally for responsiveness. Because shots are queued by pressing early and contact is resolved on the server, latency affects timing very little.

## Development

```bash
npm test          # AI-vs-AI engine matches + multiplayer integration test
npm run build     # rebuild dist/dink-pickleball.html after changing client code
```
