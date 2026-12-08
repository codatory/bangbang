# Developer Reference Report: *Bang! Bang!* (1990)

**Target Audience:** Game Designers & Software Engineers building a modern re-interpretation  
**Subject:** *Bang! Bang!* (v1.00 Shareware) by David B. Lutton II  
**Document Purpose:** Historical accuracy, rules breakdown, UI/visual reference, ballistics analysis, and architectural guidelines for modernization.

---

## 1. Executive Summary & Historical Context

*Bang! Bang!* is a minimalist, turn-based 2D artillery duel released on **October 7, 1990**, by independent developer **David B. Lutton II**. Built specifically for **16-bit Windows 3.0** (released just months earlier in May 1990), it became one of the earliest and most widely distributed graphical Windows shareware games of the early 1990s.

### 1.1 Technical & Release Metadata

| Attribute | Verified Specification |
| :--- | :--- |
| **Title** | *Bang! Bang!* |
| **Developer / Publisher** | David B. Lutton II (Solo Shareware Project) |
| **Release Date** | October 7, 1990 (v1.00 Shareware) |
| **Platform** | Microsoft Windows 3.0 / 3.x (Win16 GDI) |
| **Distribution Size** | `35,495` bytes (`bangbang.zip`) |
| **Genre** | Turn-Based Artillery / Ballistics Simulation |
| **Perspective** | Fixed-screen 2D side view |
| **Audio** | Silent (the v1.00 Win16 executable imports no sound module) |
| **Direct Inspiration** | *"SHOOT"*, an earlier artillery game written for Tektronix S-3270 ATE (Automatic Test Equipment), as credited in the game's original WinHelp file |

### 1.2 Historical Legacy & Lost Sequel Trivia
Despite its tiny footprint and stark simplicity, *Bang! Bang!* was bundled onto countless 1990s shareware floppy disks, BBS archives, and "100+ Windows Games" CD-ROMs, making it an iconic entry point into PC artillery games alongside contemporaries like *Scorched Earth* (1991) and QBasic *Gorillas* (1991).

In the v1.00 documentation, Lutton mentioned plans for expanded play. He subsequently developed ***Bang! Bang! 2.0*** featuring **modem-to-modem multiplayer** and handed it to a friend to upload to local Bulletin Board Systems (BBSes), though it was apparently never uploaded and is considered lost—making online multiplayer a poetic centerpiece for any modern re-interpretation.

### 1.3 Fact vs. Myth (Critical Corrections for Developers)
Many modern retro-game aggregator sites contain inaccurate, AI-generated summaries that conflate *Bang! Bang!* with *Scorched Earth* or *Worms*. Analysis of the original v1.00 archive, WinHelp documentation, and executable strings clarifies the true baseline:

| Common Myth | Verified 1990 Reality (*Bang! Bang!* v1.00) |
| :--- | :--- |
| "Players control movable tanks." | **False.** Players control **two stationary cannons** (one red, one green) fixed on opposite flanks of a randomly generated hilly landscape. |
| "Features multiple weapons & special shells." | **False.** There is only **one standard cannonball** with consistent physics. |
| "Wind changes randomly every turn." | **False.** Wind speed and direction are rolled **once per battle** and stay **constant** throughout the match, enabling methodical range-finding. |
| "Arrow keys aim the barrel and tanks have HP bars." | **False.** Aiming is performed through a numeric **"Cannon Fire Control"** modal dialog (`Aim!`), and combat is **one-hit kill** (no HP bars). |
| "Features booming sound effects and music." | **False.** The original Win16 binary runs in **complete silence**, relying purely on visual arc tracking and competitive tension. |

---

## 2. Visual Reference, Screenshots & UI Architecture

Because this report is delivered in plain Markdown, direct archival galleries, playable browser emulations, and gameplay captures are provided below alongside **annotated UI reconstructions** of the game's four core screens.

### 2.1 Verified Archival Screenshot Galleries & Live References
Developers should inspect these primary sources to capture pixel-accurate proportions, GDI colors, and Win3.x dialog styling:

* **LaunchBox Games Database (4 Categorized Screenshots, $514 \times 458$):**  
  [Bang! Bang! Images — Gameplay, Title, Game Select & Game Over](https://gamesdb.launchbox-app.com/games/images/101521-bang-bang)
* **RGB Classic Games (Win16 GDI Screenshot & v1.00 Info):**  
  [Bang! Bang! — RGB Classic Games](https://www.classicdosgames.com/game/Bang!_Bang!.html)
* **Internet Archive (Original Shareware Archive & In-Browser Emulation):**  
  [Windows 3.1 Shareware: `bangba` — Internet Archive](https://archive.org/details/win3_bangba)
* **Abandonware DOS (4 Gameplay Screenshots):**  
  [Bang! Bang! — Abandonware DOS](https://www.abandonwaredos.com/abandonware-game.php?abandonware=Bang%21+Bang%21&gid=3195)
* **K.K.Atlas Retro Review (Screenshots of Aiming Dialog, Win State & Misses):**  
  [Game Review: Bang Bang! — K.K.Atlas](https://kkatlas.wordpress.com/2014/08/17/game-review-bang-bang/)
* **YouTube Gameplay Captures (Motion, Arc Speed & UI Flow):**
  * [Bang! Bang! (1990) Short Gameplay Capture — PrettyOldGames (1:22)](http://www.youtube.com/watch?v=Y89ByQPqODk)
  * [Bang! Bang! (Windows 3.x) Full Gameplay — Lucas Komori (9:50)](http://www.youtube.com/watch?v=XDw6fVxYFyM)

### 2.2 Visual Aesthetic & Win16 GDI Palette
The original game looks as though it were hand-drawn in Windows Paintbrush using standard 16-color VGA/GDI primitives:
* **Window Frame:** Standard Windows 3.0/3.1 application window (commonly captured at approximately $514 \times 458\text{ px}$) with a native system menu bar (`Game`, `Aim!`, `Help`).
* **Sky & Backdrop:** Clean, flat sky-blue (or crisp high-contrast light background) so the dark flying cannonball and trajectory remain unmistakably legible.
* **Terrain:** Bright solid green silhouette forming undulating hills, valleys, and occasionally dramatic steep slopes. Cannonball impacts carve out background-colored circular craters ("divots").
* **Cannons:** Two distinct, high-contrast color-coded artillery pieces—**Red** (Player 1) and **Green** (Player 2)—rendered as classic wheeled/mounted side-profile cannons whose barrels visually update orientation.
* **Environmental Wind Cues:** Small **flags** planted on the battlefield wave/point in the direction the wind is blowing, paired with a numeric **wind speed readout** along the bottom status strip.
* **Win State Visual:** Upon a direct hit, the defeated cannon switches to a **burning cannon** graphic accompanied by a standard white Windows message box announcing the victor.

### 2.3 Annotated Screen Reconstructions

#### Screen 1: Main Battlefield Window
```text
+-------------------------------------------------------------------+
| [=]                        Bang! Bang!                    [v] [^] |
+-------------------------------------------------------------------+
|  Game   Aim!   Help                                               |
+-------------------------------------------------------------------+
|                                                                   |
|                       .  *  .                                     |
|                  . '           ' .     (Cannonball flight arc)    |
|               . '                 ' .                             |
|              /                       \                            |
|   |>        /         /\              \            |>             |
|   |  (Flag)          /  \              \    (Flag) |              |
|  _|_     /\         /    \     /\       v         _|_             |
| /   \   /  \       /      \   /  \     (O)       /   \            |
| [RED]\_/    \     /        \_/    \  (Divot)    /[GRN]            |
|  o-o         \___/                 \___________/  o-o             |
|                                                                   |
|  GREEN TERRAIN (Destructible 2D Side-View Silhouette)             |
+-------------------------------------------------------------------+
|  Wind: 12 --->     |   Turn: Player 1 (Red)   |   Score / Status  |
+-------------------------------------------------------------------+
```

#### Screen 2: The `Aim!` Modal Dialog ("Cannon Fire Control")
Triggered from the top menu bar (`Aim!`), this dialog is the primary control interface. Crucially, **each player's previous Angle and Velocity values persist** across turns so players can make deliberate incremental corrections.

```text
+---------------------------------------------------+
|               Cannon Fire Control                 |
+---------------------------------------------------+
|                                                   |
|   Angle (0 to 95 deg):     [  45.0  ]             |
|     Coarse / Fine:  [-10] [-1] [-0.1] [+0.1] [+1] [+10]
|                                                   |
|   Velocity (50 to 900):    [ 420.0  ]  km/h       |
|     Coarse / Fine:  [-10] [-1] [-0.1] [+0.1] [+1] [+10]
|                                                   |
|            [  Fire!  ]      [ Cancel ]            |
+---------------------------------------------------+
```
*(Note: The original dialog accepts direct numeric typing as well as coarse and fine step adjustments of $0.1$, $1$, and $10$.)*

#### Screen 3: `Game > Configure` Dialog
Controls match rules and difficulty modifiers without cluttering the main viewport.

```text
+---------------------------------------------------+
|                 Configure Game                    |
+---------------------------------------------------+
|  Players / Mode:                                  |
|    ( ) Two Players (Hotseat)                      |
|    ( ) Single Player / Practice                   |
|                                                   |
|  Battlefield Modifiers:                           |
|    [x] Wind Speed Enabled                         |
|    [x] Divots (Destructible Terrain Craters)      |
|                                                   |
|  Hit Accuracy / Tolerance:                        |
|    ( ) Strict   (o) Normal   ( ) Forgiving        |
|                                                   |
|            [   OK   ]       [ Cancel ]            |
+---------------------------------------------------+
```

#### Screen 4: Win State & Match Resolution
```text
+-------------------------------------------------------------------+
|  Game   Aim!   Help                                               |
+-------------------------------------------------------------------+
|                                                                   |
|                    +---------------------------+                  |
|                    |        Bang! Bang!        |                  |
|                    +---------------------------+                  |
|                    |   Player 1 Wins!          |         ( )      |
|                    |                           |        (   )     |
|                    |         [  OK  ]          |        ) ( (     |
|                    +---------------------------+       /FIRE!\    |
|  [RED]                                                 [XXXXX]    |
|   o-o  _______________________________________________/  o-o      |
+-------------------------------------------------------------------+
```

---

## 3. Complete Game Rules & Core Gameplay Loop

### 3.1 Objective & Victory Condition
Two stationary cannons face each other across a procedurally generated mountainous landscape. Players take alternating turns adjusting their **firing angle** and **muzzle velocity** to arc a cannonball over intervening terrain while compensating for wind.
* **Win Condition:** The first player to land a shot within the opponent cannon's hit zone destroys it immediately (**one-hit kill**).
* **Match Reset:** Starting a new battle generates a fresh random terrain contour and a new constant wind speed/direction.

### 3.2 Turn-by-Turn Gameplay Loop
1. **Assess the Battlefield:** Observe the relative elevation of both cannons, the height of intervening hills/peaks, the direction of the wind flags, and the numeric wind readout at the bottom of the window.
2. **Open Fire Control (`Aim!`):** Review the **remembered Angle and Velocity** from your previous shot (default values on turn 1).
3. **Adjust Parameters:**
   * **Angle:** Measured in degrees from the horizontal ($0^\circ$ to $95^\circ$). Higher angles lob shells steeply over tall ridges and expose the shell to wind for a longer flight time; flatter angles fly faster and drift less in wind but risk colliding with terrain peaks.
   * **Velocity:** Measured in $\text{km/h}$ (ranging from $50$ to $900$). Directly governs range and arc apex.
   * **Granularity:** Players can either type exact floating-point numbers or click coarse/fine step buttons ($\pm 10$, $\pm 1$, $\pm 0.1$).
4. **Fire & Observe:** The dialog closes and the cannonball travels across the 2D screen in real time.
   * **Terrain Impact:** If **Divots** are enabled, the impact carves a crater into the green hill, permanently altering the terrain for the rest of the match (potentially blasting a notch through an obstructing ridge to create a new firing lane).
   * **Off-Screen Shot:** A shell fired too high or too far exits the horizontal screen bounds and counts as a miss.
   * **Self-Hit Hazard:** Firing straight up ($90^\circ$–$95^\circ$) into a strong headwind—or firing directly into an adjacent steep slope—can cause a player to blow up their own cannon.
5. **Turn Handoff:** If the opponent survives, control passes to the other player.

### 3.3 Configurable Rules (`Game > Configure`)
* **Two-Player Hotseat vs. Solo Practice:** Designed primarily as a head-to-head desktop duel on a single machine. Solo mode allows a single player to practice ranging in on a target cannon (or play both sides). *Note: v1.00 did not include a sophisticated multi-tier AI opponent; adding a fair, human-like AI is a key opportunity for a modern remake.*
* **Wind Toggle:** Can be turned off for pure parabolic trajectories (ideal for beginners or educational use) or enabled for standard play.
* **Divots Toggle:** Toggles destructible terrain craters on or off.
* **Hit Accuracy:** Adjusts how close a shell impact must land to register as a fatal hit on the opposing cannon.

---

## 4. Core Concepts, Ballistics & Design Philosophy

### 4.1 The Secret Sauce: "Bracketing"
The defining design philosophy of *Bang! Bang!* can be summarized in one rule:

> **"Make every miss teach the next shot."**

In real-world artillery doctrine, **bracketing** is the method of firing a ranging shot, observing whether it fell **short** or **long**, bisecting the error, and converging on the target over $3$ to $5$ turns. Three deliberate design choices in Lutton's 1990 original make bracketing deeply satisfying:
1. **Persistent Inputs:** Remembering each player's previous Angle and Velocity eliminates tedious re-entry and turns every turn into a delta calculation (e.g., *"I landed slightly short—bump velocity by $+15$"*).
2. **Constant Per-Match Wind:** Because wind does not randomly re-roll mid-battle, a player's mental calibration remains valid from shot to shot. Visible chaos (a strong, steady wind) feels fair; invisible variance (unpredictable per-turn wind spikes) feels rigged.
3. **High Precision Controls:** Offering $\pm 0.1$, $\pm 1$, and $\pm 10$ increments gives players genuine surgical control when dialing in the final lethal shot.

### 4.2 Reference Ballistics Physics Model
A clean 2D ballistic model underpins the game. Let $\theta$ be the launch angle (converted to radians, $\theta_{\text{rad}} = \theta \cdot \frac{\pi}{180}$), $v_0$ be the launch speed, $g$ be downward gravitational acceleration, and $a_w$ be horizontal acceleration due to wind (positive rightward, negative leftward).

For a cannon located on the left facing right (mirror $v_{x0}$ for the right-side cannon):

$$v_{x0} = v_0 \cos(\theta_{\text{rad}}), \qquad v_{y0} = v_0 \sin(\theta_{\text{rad}})$$

With screen coordinates where $+x$ is right and $+y$ is upward from the ground baseline, the projectile position $(x(t), y(t))$ at elapsed flight time $t$ is governed by:

$$x(t) = x_0 + v_{x0} t + \frac{1}{2} a_w t^2$$

$$y(t) = y_0 + v_{y0} t - \frac{1}{2} g t^2$$

With instantaneous velocity components:

$$v_x(t) = v_{x0} + a_w t, \qquad v_y(t) = v_{y0} - g t$$

#### Key Gameplay Consequences of These Equations
* **Quadratic Range vs. Linear Power:** On level ground with zero wind ($a_w = 0$), horizontal range is:
  $$R = \frac{v_0^2 \sin(2\theta_{\text{rad}})}{g}$$
  Because range scales with $v_0^2$, small velocity changes at high speeds move the impact point much farther than identical changes at low speeds.
  * *Modern Design Tip:* If your remake replaces raw $\text{km/h}$ with a $0$–$100$ "Power" meter $P$, mapping launch speed as $v_0 = v_{\max} \sqrt{\frac{P}{100}}$ makes level-ground range $R \propto P$ **linear**, making mental arithmetic vastly more intuitive for modern players.
* **Wind Exposure Time:** Because horizontal wind drift is $\Delta x_{\text{wind}} = \frac{1}{2} a_w t^2$, a high lob ($\theta = 75^\circ$) spends far more time aloft and drifts dramatically more than a flat trajectory ($\theta = 30^\circ$). This creates a natural tactical tradeoff between clearing steep mountains and minimizing wind error.

### 4.3 Procedural Terrain & Destructible Divots
* **Heightmap Representation:** The battlefield can be stored as a 1D array of elevation values $H[x]$ (or a 2D bitmask if overhanging caves/tunnels are desired in a modern remake).
* **Generation Constraints:**
  1. Place Cannon 1 in the left $10\%$–$20\%$ horizontal band and Cannon 2 in the right $80\%$–$90\%$ band.
  2. Flatten a small horizontal pad beneath each cannon so sprites sit cleanly on level ground.
  3. Generate rolling hills and central peaks via summed sine waves (Fourier synthesis) or midpoint displacement, clamping minimum/maximum heights so at least one valid parabolic arc exists between the cannons.
* **Crater ("Divot") Carving:** On impact at $(x_c, y_c)$ with blast radius $r$, subtract the circular intersection from the terrain mask (or lower heightmap columns $x \in [x_c - r, x_c + r]$ by the chord depth $\Delta y = \sqrt{r^2 - (x - x_c)^2}$).

---

## 5. Developer Blueprint: Building a Modern Re-Interpretation

### 5.1 What to Preserve (The Core DNA)
* **Bracketing First:** Keep previous-shot values locked in and visible at the start of every turn.
* **Readable, Honest Physics:** Wind direction and strength must be unmistakable at a glance; every shell should follow deterministic, learnable physics.
* **Instant Comprehension:** A new player should understand the battlefield, wind, cannons, and objective within five seconds of launching the game—no bloated tutorial walls required.
* **Terrain as a Tactical Actor:** Hills block direct lines of fire, and craters visibly scar and reshape the battlefield over the course of a duel.

### 5.2 Common Remake Pitfalls to Avoid
Post-mortems of modern *Bang! Bang!* web remakes highlight several recurring traps that ruin game feel:

1. **Re-Rolling Wind Every Turn:** Randomly resetting wind every shot destroys bracketing and makes misses feel unfair.
   * *Fix:* Keep wind **fixed per match** (Classic/Easy mode), or apply only a **gentle bounded drift** (e.g., $\pm 1$ or $\pm 2$ units per turn) in Advanced/Hard modes.
2. **Frame-Rate-Dependent Physics:** Stepping projectile motion once per `requestAnimationFrame` causes shells to fly twice as fast on $120\text{ Hz}$ monitors as on $60\text{ Hz}$ displays.
   * *Fix:* Use a **fixed physics timestep** (e.g., $\Delta t = \frac{1}{120}\text{ s}$) decoupled from rendering.
3. **Bullet Tunneling Through Thin Ridges:** Checking collision only at discrete frame endpoints allows fast shells to skip straight through narrow mountain peaks.
   * *Fix:* Use **swept segment collision** (raycast / Bresenham step along the line segment from $(x_{n-1}, y_{n-1})$ to $(x_n, y_n)$).
4. **Lying Hitboxes:** Using an oversized circular hitbox around a small cannon sprite causes frustrating "phantom hits" in empty air.
   * *Fix:* Match collision geometry closely to the rendered cannon silhouette, and visually telegraph any splash damage radius via the explosion ring.
5. **Inconsistent Multi-Weapon Physics:** If you add multiple weapons, giving each weapon arbitrary secret gravity or speed multipliers ruins the player's learned intuition from previous shots.
   * *Fix:* Keep a **unified flight model** across standard weapons so angle and power intuition transfers seamlessly, differentiating weapons through post-flight or payload behavior (e.g., cluster split, bounce, crater digger, heavy splash).

### 5.3 High-Value Modernization Opportunities
To elevate *Bang! Bang!* for modern desktop and mobile audiences while honoring David Lutton's original vision:

| System | 1990 Original Baseline | Modern Re-Interpretation Ideas |
| :--- | :--- | :--- |
| **Aiming Controls** | Modal numeric dialog (`Aim!`) with $\pm 0.1$, $\pm 1$, $\pm 10$ buttons | **Hybrid Controls:** Direct mouse/touch drag-to-aim on the cannon *plus* an always-accessible docked numeric/fine-tune bar for surgical bracketing. |
| **Bracketing Aids** | Persisted Angle/Velocity numbers only | Subtle dotted **ghost trail of your last shot**, impact marker (`SHORT` / `LONG` readout), and optional short muzzle preview arc (toggleable for Classic purists). |
| **Single-Player AI** | Basic solo practice | **Bracketing AI:** Instead of solving the exact ballistic equation on turn 1, simulate a human opponent that deliberately starts with an estimate and narrows its error each turn according to difficulty tier. |
| **Multiplayer** | Local 2-player hotseat (modem v2.0 was lost) | Local hotseat **plus** invite-link **deterministic online multiplayer** (server stores ordered action logs; both clients run identical math). |
| **Audio & Game Feel** | Completely silent | Punchy procedural or sampled SFX (cannon ignition thump, ascending/descending whistle, dirt crunch, distant explosion, gentle wind ambience), subtle screen shake, recoil kick, and lingering smoke drifting in the wind direction. |
| **Optional Modern Modes** | Single-cannon, one-hit kill, 1 map style | Keep **"Classic 1990 Mode"** (one-hit kill, constant wind, single shell) as a selectable preset alongside a **"Modern Mode"** (e.g., $100\text{ HP}$ with readable splash damage, biomes with distinct gravity/hazards, Sudden Death tie-breaker after turn $20$, or a small curated weapon draft). |

### 5.4 Recommended Engine Architecture ("Simulate Once, Play Back")
For rock-solid consistency across monitor refresh rates, replays, AI evaluation, and online multiplayer, decouple **simulation** from **animation**:

1. **Deterministic Seeded State:** Initialize every match from a single PRNG `seed` (generating terrain, cannon coordinates, and wind).
2. **Input Record:** Represent each turn purely as a compact immutable action: `{ playerId, angleDeg, velocityOrPower, weaponId }`.
3. **Headless Fixed-Timestep Solver:** When a player fires, run the entire ballistic integration at a fixed $120\text{ Hz}$ step immediately to compute the full trajectory array, exact swept impact coordinates, terrain deformation delta, and hit/miss verdict.
4. **Unified Consumers:** Feed that single computed result to:
   * **Live Playback Renderer** (interpolates projectile, smoke trail, explosion particles, and crater carving at any display refresh rate).
   * **Last-Shot Ghost Trail Overlay** (reads the recorded path directly).
   * **AI Opponent & Replays** (zero desync between what is calculated and what is displayed).
   * **Online Lockstep Referee** (clients exchange tiny input payloads rather than real-time coordinates, making matches bandwidth-light and cheat-resistant).