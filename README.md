# Bang! Bang! — a 1990 duel, rebuilt

**▶ Play it now: <https://www.codatory.page/bangbang/>**
(alias <https://codatory.github.io/bangbang/> redirects there)

A modern remake of **Bang! Bang!** (1990) by David B. Lutton II: two fixed cannons,
one cannonball a turn, one direct hit to win the round, and a wind that never
changes once the round starts.

The "modern take" is *feel and access*, not new rules — drag-to-aim, a bracketing
AI opponent, procedural audio, particles and screen shake, best-of-N rounds, and
shareable seeds. The 1990 rules are untouched.

Pushes to `main` build and publish to GitHub Pages automatically via
`.github/workflows/pages.yml`. Append `?seed=4242` (any number, or any word) to
replay an exact battlefield — same seed, same hills, same wind.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # 39 headless sim tests (no browser needed)
npm run build      # tsc --noEmit + vite build  (~19 kB gzipped, zero runtime deps)
npm run preview    # serve the production build
```

## How to play

Fire over the hills at the other gun. Miss, read `SHORT BY 42 M` on the status
strip, and correct. Range grows with the **square** of velocity, so the same
nudge moves the landing point much further at high power than at low. Three or
four shots should put you on target.

| Control | |
| :-- | :-- |
| Drag on the field | swing the barrel |
| Wheel over the field | velocity (`Shift` ±10, `Alt` ±0.1) |
| `A`/`D`, `←`/`→` | angle (`Shift` coarse, `Alt` fine) |
| `W`/`S`, `↑`/`↓` | velocity (`Shift` coarse, `Alt` fine) |
| `Space` / `Enter` | fire |
| `H` `C` `M` `N` | help, configure, mute, new match |

Angle runs 0–95°, velocity 50–900 km/h, with ±0.1 / ±1 / ±10 steps — the same
envelope and granularity as the original's `Aim!` dialog. Each player's previous
angle and velocity persist and prefill their next turn, which is what turns every
turn into a delta calculation instead of a fresh guess.

A steep lob into a headwind comes down on your own gun, and a crater under your
wheels drops the gun with it. Both are legal. Both are your own fault.

## Architecture: simulate once, play back

```
seed ──> RoundState ──> input {playerId, angleDeg, velocityKmh}
                              │
                    resolveShot()   ← headless, DOM-free, fixed dt = 1/120 s
                              │
                    ShotResult { path[], impact, verdict, terrainAfter }
                              │
        ┌─────────────────────┼──────────────┬──────────────────┐
   playback renderer     ghost trail     AI self-evaluation   seed link
```

`src/sim/` is pure and DOM-free: it runs in Node under Vitest, and the renderer
only ever *interpolates* a shot that was already solved in full. That buys four
things at once — physics that cannot vary with monitor refresh rate, an AI that
evaluates with the identical code path the player watches, ghost trails that
cannot disagree with what happened, and round replays that are just the input log
replayed against the same seed.

The pitfalls the design report calls out are each handled explicitly:

- **Frame-rate-dependent physics** — semi-implicit Euler at a fixed `dt = 1/120 s`,
  decoupled from `requestAnimationFrame` (`sim/ballistics.ts`, `playback.ts`).
- **Bullet tunnelling** — every step's segment is walked in sub-pixel increments,
  never sampled at its endpoint. A max-velocity shell cannot skip a 1-px spike
  (covered by a test).
- **Lying hitboxes** — the kill box is the drawn carriage silhouette, scaled only
  by the advertised Strict/Normal/Forgiving setting. No invisible padding.
- **Wind re-rolled per turn** — wind is rolled once per round and never changes,
  which is what makes bracketing fair.

Terrain is a 480-column heightmap; craters lower columns by the chord depth
`√(r² − (x−xc)²)`. Every generated map is *proved* solvable by grid-searching the
real solver for a shot that reaches each cannon before the round is allowed to
start (`sim/battlefield.ts`).

## The AI brackets instead of solving

`sim/ai.ts` does not compute the exact firing solution and fire it. It estimates,
fires, reads where its shell landed, and applies the same square-root correction a
human does — damped, because people over- and under-correct, and jittered, so it
misses in recognisable ways. Tier controls the size of the first estimate's error,
how much of the ideal correction gets applied, and whether it reads the ridge line
and compensates for wind up front.

| Tier | First-shot error | Correction applied | Per-shot jitter |
| :-- | :-- | :-- | :-- |
| Recruit | ±34% | 60% | σ 7.5% |
| Gunner | ±17% | 80% | σ 3.5% |
| Master gunner | ±8.5% | 95% | σ 1.4% |

A typical Master gunner turn sequence, from the test suite:

```
a=28.6 v=598.0  err=+28.3 LONG
a=27.9 v=575.2  err=+21.0 LONG
a=28.4 v=558.4  err=+18.7 LONG
a=28.0 v=555.3  err= +7.2 HIT
```

## Layout

```
src/
  sim/        pure + deterministic, no DOM (rng, constants, terrain, ballistics,
              shot, battlefield, rules, ai)
  render/     palette, in-code 5x7 bitmap font, procedural sprites, dithered
              terrain raster, particles, back-buffer upscale
  ui/         fire control panel, dialogs, input bindings, HUD
  audio/      WebAudio synthesis — the 1990 original shipped silent
  playback.ts animates a solved ShotResult at any refresh rate
  main.ts     the phase machine that ties it together
tests/        Vitest, sim only
scripts/      headless Chrome screenshot + soak drivers (dev only)
```

Everything is self-contained: sprites are drawn procedurally onto a 480×270
back buffer and integer-upscaled with `image-rendering: pixelated`, HUD text uses
a hand-authored bitmap font, and all audio is synthesised. No assets, no runtime
dependencies, no network access.

## Not in this version

HP/splash "Modern mode", multiple weapons, biomes, and online multiplayer. The
deterministic input log in `RoundState.shotLog` is the seam a lockstep referee
would slot into later — a fitting nod to *Bang! Bang! 2.0*, the modem-multiplayer
sequel that was built and then lost.
