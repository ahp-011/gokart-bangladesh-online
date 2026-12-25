# GoKart Bangladesh

**A 3D go-kart race you play in your browser, on the GoKart Courtside track in Dhaka.**
Race five computer drivers, or get a code and race up to five friends, each from their own home.

### [▶ Play it now: gokart-bangladesh-online.vercel.app](https://gokart-bangladesh-online.vercel.app/)

Nothing to install and no account. You need a computer with a keyboard or a gamepad; there are no touch controls for phones yet.

![Go-karts racing down the track between yellow and black tyre walls](docs/race.jpg)

## What you get

- **A real track.** The circuit follows the shape of GoKart Courtside in Dhaka, with its tyre walls, bridge and banners.
- **Three laps or six.** Visitors to the real track report the same two rides. Pick either on any level.
- **Six karts.** Alone, you start last and fight your way to the front.
- **Three kinds of kart.** Drive the race kart, a buggy with a roll cage or a dirt kart with knobbly tyres, each in six colours. They all drive the same, so every race is fair.
- **Three levels.** Each one is faster and has tougher hurdles.
- **Racing with friends.** One of you gets a short code, and the others join with it from anywhere.
- **Your best laps.** The game remembers your fastest lap and your best race on each level.

![The race kart, the buggy and the dirt kart side by side on the track](docs/karts.jpg)

## How to play

1. Open [the game](https://gokart-bangladesh-online.vercel.app/).
2. Pick a level, three or six laps, a kart and its colour.
3. Press **Start race** and wait for the green lights.

| | Keyboard | Gamepad |
|---|---|---|
| Accelerate | `W` or `↑` | Right trigger or A |
| Brake and reverse | `S` or `↓` | Left trigger or B |
| Steer | `A` `D` or `←` `→` | Left stick or d-pad |
| Drift | `Space` | Right bumper or X |
| Change camera | `C` | Y |
| Back to the track | `R` | Back / View |
| Pause | `Esc` or `P` | Start / Menu |

### Levels

| Level | Top speed | What is in your way |
|---|---|---|
| **Easy** | 60 km/h | A few cones. The kart helps you steer, and crashes cost little. |
| **Medium** | 85 km/h | Tyre stacks, speed bumps and oil. Crashes hurt. |
| **Fast** | 110 km/h | Moving barriers, concrete blocks, rough ground and more oil. No steering help. |

![A concrete barrier narrows the track on the Fast level](docs/hurdles.jpg)

**Tips:** brake before the corner, not in it. Stay off the sand, because it slows you down. If the game is not smooth, choose a lower setting under **Graphics** in the menu.

## Race with friends

1. Press **Race with friends**, type your name and press **Get a code**.
2. Send your friends the code, or press **Copy link** to send a link with the code already in it.
3. When everyone is in the list, choose a level and the number of laps, and press **Start race**.

| The room | The race |
|---|---|
| ![A room with its code and two players](docs/room.jpg) | ![Two friends on the track, with a name above the other kart](docs/friends.jpg) |

- **Keep your tab open if you made the room.** It runs in your browser and closes when you leave.
- Computer drivers can take the free karts.
- If a friend loses their connection, they have a minute to come back. A computer driver takes over meanwhile.
- Some networks, mostly mobile data and strict office ones, block direct connections between players. The game tells you when that happens. Let someone else make the room, or try another connection.

## Run it on your own PC

You only need this to change the game or to keep your own copy. To play, use the link above.

1. Install [Node.js](https://nodejs.org) (the LTS version, 22.12 or newer).
2. Download the game: press the green **Code** button on this page, then **Download ZIP**, and unzip it. With Git, use:

   ```bash
   git clone https://github.com/ahp-011/gokart-bangladesh-online.git
   ```

3. Open a terminal in the game's folder and run:

   ```bash
   npm install
   ```

   ```bash
   npm run dev
   ```

4. Open <http://localhost:3000> in your browser.

Racing with friends works from your own copy too, but send them the code, not the link: a `localhost` link only opens on your PC.

**One file, no terminal:** `npm run build:single` packs the whole game into `gokart-bangladesh.html`, which opens with a double-click. You still need internet to race with friends.

## For developers

Built with [Next.js](https://nextjs.org), [React Three Fiber](https://r3f.docs.pmnd.rs), [Three.js](https://threejs.org) and TypeScript.

| Command | What it does |
|---|---|
| `npm run dev` | Runs the game on your PC and reloads it when you change the code. |
| `npm run build` | Builds the whole game as a static site in `out/`. |
| `npm run build:single` | Packs the game into one file. |
| `npm test` | Tests races, rooms and bad connections, without graphics. |

### Put your own copy online

**Vercel:** import the repository and press Deploy; it needs no settings. Every push to `main` then updates the site.

**Anywhere else:** `out/` is a static site, so any web host will do, from any folder. Racing with friends needs nothing more.

Settings, all optional, are read when the game is built:

| Variable | What it does |
|---|---|
| `NEXT_PUBLIC_ICE` | A relay (TURN server) for players whose networks refuse direct connections, as a JSON list: `[{"urls":"turn:relay.example.com:3478","username":"…","credential":"…"}]`. Players' browsers receive these details, so they are not secret. |
| `NEXT_PUBLIC_MATCHMAKER` | Your own [PeerServer](https://github.com/peers/peerjs-server) instead of the free public one, such as `https://peers.example.com/`. |
| `NEXT_PUBLIC_GAME_SERVER` | Runs rooms on a server instead of in a player's browser: `wss://your-server/friends`. See below. |

Without a relay, some pairs of players cannot connect.

#### Rooms on a server

`npm run build:server` makes `online/`, a Node.js program that serves the game and runs the rooms; `npm run start:server`
runs it. Every player who can open the page can then race, and a room outlives whoever made it. It needs a host that keeps
a program running and allows WebSockets. `render.yaml` holds the settings for Render.

### Where things are

| Folder | What it holds |
|---|---|
| `src/sim` | The race itself: track, kart handling, hurdles, computer drivers, lap timing. No graphics code. |
| `src/game` | The 3D world, cameras, effects, sound and controls. |
| `src/ui` | Menus, rooms and the on-screen display. |
| `src/net` | Racing with friends: rooms, connections, and driving ahead of the host's news. |
| `src/server` | The optional program that runs rooms on a server. |
| `scripts/bake-trees.mjs` | Regenerates the tree models (needs Playwright). |

The race kart is built in `src/game/kartModel.ts`, and the buggy and the dirt kart in `src/game/offroad.ts`.

To change difficulty, edit `src/sim/levels.ts` (speed, grip, crash penalty, rivals' pace) and
`src/sim/obstacles.ts` (hurdle positions). The circuit is the `SURVEY` list in `src/sim/track.ts`: the real
track, enlarged by `SCALE`.

The brand is in `src/game/brand.ts` (wordmark and colours), `src/app/globals.css` (screens),
`src/sim/liveries.ts` (kart colours and drivers) and `src/game/scenery.ts` (venue, signs and murals).

### How racing with friends works

Whoever gets the code becomes the host: the room runs in their browser (`src/net/host.ts`), so it closes when they leave.
A free public service, [PeerJS](https://peerjs.com), introduces friends' browsers to the host's by the code. After that they
talk directly over WebRTC (`src/net/peer.ts`), which means that people in a room can see each other's internet address, as in many video calls.

The host's browser runs the race with the same `Race` class as the single-player game, and sends its state 20 times a second.
Each browser runs its own copy slightly ahead of that, so your kart answers at once. When news arrives, the copy
goes back to that moment and replays your controls up to the present (`src/net/sync.ts`); any small difference fades out
over a few frames. A player whose connection drops has a minute to get back in, and a computer driver takes the wheel meanwhile.

## Credits

- **Track shape:** [OpenStreetMap](https://www.openstreetmap.org/copyright) data, © OpenStreetMap contributors (ODbL). The licence requires this credit, so keep it if you publish your own copy.
- **Sky, asphalt, soil and grass:** [Poly Haven](https://polyhaven.com) (CC0).
- **Trees:** grown with [ez-tree](https://github.com/dgreenheck/ez-tree) (MIT).
- **Font:** Barlow (OFL).
- **Kart, driver, circuit, buildings and sounds:** made in code for this game.

Made by [Aman Hasan](https://github.com/ahp-011).

The GoKart name and logo belong to GoKart Bangladesh. Ask them before you use either in your own project.
