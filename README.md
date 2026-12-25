# GoKart Bangladesh

A 3D go-kart race for the browser, set at the GoKart Courtside track in Dhaka: three laps, six karts, three levels.
Race computer drivers alone, or up to six friends in a room with a code. Built with Next.js, React Three Fiber and Three.js.

## Run it

    npm install
    npm run dev            # http://localhost:3000
    npm run build          # the whole game as a static site, in out/
    npm run build:single   # one file, gokart-bangladesh.html, that opens with a double-click
    npm test               # races, rooms and bad connections, without graphics

Needs Node.js 20 or newer.

## Put it online

**Vercel:** import the repository and press Deploy; it needs no settings. Every push to `main` then updates the site.

**Anywhere else:** `out/` is a static site, so any web host will do, from any folder. Racing with friends needs nothing more.

Settings, all optional, are read when the game is built:

| Variable | What it does |
|---|---|
| `NEXT_PUBLIC_ICE` | A relay (TURN server) for players whose networks refuse direct connections, as a JSON list: `[{"urls":"turn:relay.example.com:3478","username":"…","credential":"…"}]`. Players' browsers receive these details, so they are not secret. |
| `NEXT_PUBLIC_MATCHMAKER` | Your own [PeerServer](https://github.com/peers/peerjs-server) instead of the free public one, such as `https://peers.example.com/`. |
| `NEXT_PUBLIC_GAME_SERVER` | Runs rooms on a server instead of in a player's browser: `wss://your-server/friends`. See below. |

**Without a relay, some pairs of players cannot connect,** mostly on mobile data and strict office networks. The game tells them so.

### Rooms on a server

`npm run build:server` makes `online/`, a Node.js program that serves the game and runs the rooms; `npm run start:server`
runs it. Every player who can open the page can then race, and a room outlives whoever made it. It needs a host that keeps
a program running and allows WebSockets. `render.yaml` holds the settings for Render.

## Where things are

| Folder | What it holds |
|---|---|
| `src/sim` | The race itself: track, kart handling, hurdles, computer drivers, lap timing. No graphics code. |
| `src/game` | The 3D world, cameras, effects, sound and controls. |
| `src/ui` | Menus, rooms and the on-screen display. |
| `src/net` | Racing with friends: rooms, connections, and driving ahead of the host's news. |
| `src/server` | The optional program that runs rooms on a server. |
| `scripts/bake-trees.mjs` | Regenerates the tree models (needs Playwright). |

To change difficulty, edit `src/sim/levels.ts` (speed, grip, crash penalty, rivals' pace) and
`src/sim/obstacles.ts` (hurdle positions). The circuit is the `SURVEY` list in `src/sim/track.ts`: the real
track, enlarged by `SCALE`.

The brand is in `src/game/brand.ts` (wordmark and colours), `src/app/globals.css` (screens),
`src/sim/liveries.ts` (karts and drivers) and `src/game/scenery.ts` (venue, signs and murals).

## How racing with friends works

Whoever gets the code becomes the host: the room runs in their browser (`src/net/host.ts`), so it closes when they leave.
A free public service, [PeerJS](https://peerjs.com), introduces friends' browsers to the host's by the code. After that they
talk directly over WebRTC (`src/net/peer.ts`), which means that people in a room can see each other's internet address, as in many video calls.

The host's browser runs the race with the same `Race` class as the single-player game, and sends its state 20 times a second.
Each browser runs its own copy slightly ahead of that, so your kart answers at once. When news arrives, the copy
goes back to that moment and replays your controls up to the present (`src/net/sync.ts`); any small difference fades out
over a few frames. A player whose connection drops has a minute to get back in, and a computer driver takes the wheel meanwhile.

## Credits

Sky, asphalt, soil and grass: [Poly Haven](https://polyhaven.com) (CC0). The track and
fence follow [OpenStreetMap](https://www.openstreetmap.org/copyright) data, © OpenStreetMap contributors (ODbL);
keep the credit on the menu when you publish the game. Trees grown with
[ez-tree](https://github.com/dgreenheck/ez-tree) (MIT). Fonts: Barlow (OFL). The kart, driver, circuit,
buildings and sounds are generated in code. 

The GoKart name and wordmark belong to GoKart Bangladesh. The wordmark was traced from the profile picture
of their Facebook page, and the venue was modelled by eye from published photos. Get the company's
agreement before you publish the game.
