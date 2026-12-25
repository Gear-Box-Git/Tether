# Tether

A 60-second sock fight on a washing line, on top of a washing machine. Two pairs, each joined by
an elastic line. Knock both of the other pair off the lid.

## Play

    npm start            # then open http://localhost:5173

There is nothing to install or build. You need Node 20 or later for the little server, or use any static host.

| | Move | Pull |
|---|---|---|
| Keyboard, player 1 | W A S D | Space |
| Keyboard, player 2 | Arrow keys | Enter, right Shift or right Ctrl |
| Gamepad | Stick or d-pad | Any face button or trigger |
| Touch | Left thumb | Pull button |

- **Slingshot:** pull while your partner runs away from you. They fly.
- **Clothesline:** run either side of an enemy with the line tight.
- **Haul back:** if your partner goes over, hold pull before their weight drags you after them.
- **Spin cycle:** at 30 seconds the edge starts to fall off.

One to four people can play on one screen. The computer takes every seat that has nobody in it.

## Work on it

    npm test                                  # physics and computer players
    npm run tournament -- 50 lid 1 1          # balance numbers from computer v computer rounds
    node tools/playtest.mjs 1280x720 drum     # plays a match in headless Chromium, pictures in shots/

Every number that changes the feel of the game is in `src/config.js`. The design and the way the
modules fit together are in `docs/ARCHITECTURE.md`. Three.js r180 is in `vendor/` under its MIT licence.
