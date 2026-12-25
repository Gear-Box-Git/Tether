# Tether: design and module contracts

## The game
Two pairs of socks fight on top of a washing machine. The socks in a pair are joined by an
elastic washing line. Each sock has two verbs: **move** and **pull**.

- **Pull** plants you, ducks you, and reels the line in. Your partner comes flying past.
- **Clothesline**: run either side of an enemy with the line taut and it takes their legs out.
- **Slingshot**: your partner runs away to stretch the line, you pull, and they become a missile.
- **Dangle**: a sock that goes over hangs from its partner. Pull to haul it back, before the
  weight drags you over too. A pair is out only when both are over.
- **Spin cycle**: from 30 s the outside ring shakes loose in steps, down to nothing at 68 s (on the drum, down to the rim of the hole).

First pair to 3 rounds wins. One person steers one sock; the computer steers any empty seat.

## Look
Wash day, drawn like a vintage detergent box. A round white enamel platform stands in a sea of
turquoise water and thick white suds, against a butter yellow (#ffd23f) world. Team Stripes is
tomato red and cream; Team Dots is royal blue and white. Pattern, not only colour, tells teams
apart. Socks are chunky sock puppets with googly eyes. Display type "Chango", body "Figtree".

## Rules for all code
- Plain ES modules, no build step, no bundler, no dependencies apart from `vendor/three.module.min.js`
  (r180), imported by RELATIVE path, e.g. `import * as THREE from '../../vendor/three.module.min.js'`.
- No network requests, except the Google Fonts stylesheet in index.html. No image or sound files: all
  art is geometry, shaders or canvas textures, and all sound is synthesised.
- Must run at 60 fps on an ordinary laptop and work on phones. No per-frame allocation storms.
- The page runs in a sandboxed iframe: no alert/confirm, no pointer lock, localStorage may throw.
- `src/sim` never touches the DOM. Everything else only READS the sim.
- Honour prefers-reduced-motion by cutting shake and flashing.
- Comment why, not what. British spelling in on-screen text, plain words.

## Coordinates
Ground plane x/z, y up, metres. The camera looks towards -z, so screen right = +x, screen up = -z.
`facing` is an angle: direction (cos f, sin f) in (x, z). Seats 0,1 = team 0 (starts left); 2,3 = team 1.

## Data: `view` (from sim.view(), also the replay frame format)
See the bottom of `src/sim/sim.js`. Bodies: `{id, team, x,y,z, vx,vy,vz, facing, state, stateTime,
roll, bracing, duck, grip 0..1, spent, grace}`; state is `up | tumble | dangle | fall`. y is the height of the
sock's FEET. Dangling socks sit just outside the rim at negative y. Ropes: `{nodes:[{x,z}...],
tension, stretch, rest, touching}`, ends are the two bodies. Arena: `{id, radius, fullRadius, hole,
nextRadius|null, dropIn|null}`; nextRadius means the ring outside it is about to fall.

## Events (from sim.drain())
`{type, time, ...}`: pull{seat,stretch} clothesline{seat(victim),by,power,x,z} slam{same}
bonk{same, hit own partner} bump{seat,by,power,x,z} land{seat,power} dangle{seat,by|null,how}
rescue{seat,by|null if it climbed back alone} out{team,seat,by|null,how} shrinkWarn{radius} shrink{radius} roundOver{winner|null}.
`by` may be null for `dragged` too, when nobody hit the pair first. `how`: clothesline | slam | friendly | dragged | self. Power is about 5 (light) to 20 (huge).
The result card also has `floor` (the edge fell away) and `friendly`, which `src/match/banter.js` works out when the sim says `self`.

## Module APIs
- `src/ai.js`: `createAI({seat, level: 0|1|2, seed})` -> `{ think(sim, humanSeats) -> {x,z,pull} }`, called every STEP.
- `src/render/index.js`: `createRenderer(canvas)` -> `{ setArena(id), setSeats(seats), frame(view, events, {dt, mode, focus}),
  resize(w, h, dpr), project(seat) -> {x, y, visible} (CSS px, above the head), setReducedMotion(bool) }`.
  mode: `menu` (slow orbit, attract) | `play` | `replay` (tight on focus {x,z}, dramatic) | `victory`.
  `dt` is already scaled for slow motion. A new round is a view whose time went backwards: reset then.
- `src/render/world.js`: `createWorld(scene)` -> `{ setArena(id), update(view, events, dt), reset() }`: platform, water, suds, backdrop, lights.
- `src/render/fx.js`: `createFx(scene)` -> `{ update(view, events, dt), reset() }`: bursts, splashes, bubbles, trails.
- `src/render/sock.js`: `createSock(seat)` -> `{ group, update(body, {mate, bodies, events, dt, time}), reset(), setMood(mood) }`; mood `null|'win'|'lose'`.
- `src/render/line.js`: `createLine(team)` -> `{ group, update(rope, bodyA, bodyB, arena, dt), reset() }`.
- `src/audio.js`: `createAudio()` -> `{ unlock(), play(events), update(view, dt, mode), ui(name), stinger(name), setMusic(bool), setSfx(bool) }`.
  ui: `move|select|back`; stinger: `count|go|roundWin|roundLose|draw|matchWin`.
- `src/input.js`: `createInput(root)` -> `{ devices() -> [{id,label}], read(deviceId) -> {x,z,pull}, onPress(cb(action)) , rumble(deviceId, strength), showTouch(bool) }`.
  Device ids: `wasd, arrows, pad0..pad3, touch`. Actions: `start, back, up, down, left, right`.
- `src/ui/index.js`: `createUI(root, {input, audio, actions})` -> `{ showTitle(), showHud(match), updateHud(view, match, dt), tags(list),
  countdown(n|'GO'|null), caption(text, {tone, big}), replay(bool), roundCard({winner, how, line, scores, rounds}), matchCard({...}), pause(bool) }`.
  actions supplied by main: `start(setup) next() rematch() quit() resume() pause() setOption(key, value)`.
  `setup`: `{ seats: [{kind:'human'|'ai', device|null} x4], level: 0|1|2, arena: 'lid'|'soap'|'drum'|'shuffle' }`.
  `match`: `{ scores:[a,b], target:3, round, seats, arena, time }`.
  `tags` list: `[{seat, label, x, y, visible, team, grip, human}]`, name tags that follow humans.
- `src/main.js`: match flow, fixed-step loop, replays. Owns everything that joins the parts.
