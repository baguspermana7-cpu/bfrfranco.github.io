# Motion standard — resistancezero.com

> Read this before adding or changing any animation or transition.
> Source philosophy: Emil Kowalski's animation work (`~/.claude/skills/animate`).
> Gate: `node tools/test-rz-motion.mjs --strict`.

Every number here was measured on this codebase before it was written down.
Opened 2026-10-06 (v3.12.2).

---

## What was measured first

| measurement | value |
|---|---|
| duration declarations across `css/*.css`, `styles*.css` and the 29 article pages | **825** |
| `--ease-*` tokens that existed | **0** — every curve was hand-written or a browser default |
| declarations over 300ms | 220 |
| …of those, constant or decorative motion allowed to be long (aurora 22s, marquee 60s, the documented 0.9s card shine sweep) | 102 |
| …**UI-interaction transitions over 300ms — the ones the ceiling is actually about** | **9** |
| article pages carrying inline motion with no `prefers-reduced-motion` handling of their own | **24 of 29** |

The ceiling is a real rule with a small backlog, not a sweep. **220 is not 220
defects** — a count is not a finding until someone asks what the number means.

---

## 1 · Should it animate at all?

This gate exists to produce **zero lines of code** sometimes. That is a success.

| how often the user sees it | decision |
|---|---|
| 100+ times a day — keyboard shortcuts, the command palette (`Ctrl/Cmd+K`, `/`) | **no animation, ever** |
| tens of times a day — hover, list navigation | near-imperceptible or nothing |
| occasional — modals, drawers, sheets, toasts | standard animation |
| rare or first-time — onboarding, a success state | the delight budget lives here |

**Keyboard-initiated is a disqualifier, not a judgement call.** `rz-command-palette.js`
is opened by shortcut hundreds of times a day and must stay instant. Raycast has
no open/close animation, and that is correct.

**Data the reader is acting on does not move for style.** A number in a cockpit
KPI, a figure's geometry, a table row — these may animate to encode a *state
change*, never to decorate.

## 2 · Name the purpose

Feedback · spatial consistency · state indication · preventing a jarring change ·
explanation (marketing only) · delight (rare tier only).

Can't name it in one of those words? Don't build it.

## 3 · The tokens

Defined on `:root` in `css/rz-article-dark.css`. **Use them; do not fork a
parallel scale.**

```css
--rz-ease-out:cubic-bezier(.23,1,.32,1);       /* entering or exiting */
--rz-ease-in-out:cubic-bezier(.77,0,.175,1);   /* moving on screen */
--rz-ease-drawer:cubic-bezier(.32,.72,0,1);    /* drawers and sheets (iOS-like) */

--rz-dur-press:120ms;    /* button press feedback */
--rz-dur-tip:160ms;      /* tooltips, small popovers */
--rz-dur-menu:200ms;     /* dropdowns, selects, toasts */
--rz-dur-panel:280ms;    /* modals, drawers, sheets */
--rz-dur-explain:600ms;  /* marketing / explanatory ONLY */
--rz-dur-draw:640ms;     /* hub figure reveal (clip-path draw), css/rz-hub.css; explanatory, once per figure */
```

**Rendered duration ratchet (v3.138.6).** `tools/audit-editorial-render.mjs` counts every computed
`transition-duration` that is neither 0 nor one of the tokens above (parsed from this block, ±1 ms) as `dur`, per
page, in `tools/editorial-render-ratchet.json`; a page's `dur` may only fall. Most of today's count is the 150 ms
and 300 ms literals the tokens were meant to replace. A token added here is allowed there.

There is deliberately **no `--rz-ease-in`**. `ease-in` starts slow, which delays
the exact moment the user is watching: `ease-out` at 200ms *feels* faster than
`ease-in` at 200ms.

**UI motion stays under 300ms.** A 180ms dropdown reads as more responsive than
a 400ms one. Longer than that needs a reason written at the declaration.

## 4 · Properties

- **`transform` and `opacity` only.** They skip layout and paint and run on the
  GPU. `width`/`height`/`margin`/`padding`/`top`/`left` trigger all three.
  `clip-path` is the sanctioned fourth; `height` is tolerated only for
  accordions, where there is no transform equivalent.
  *Open item:* `css/ltc-lab.css` animates `width` on `.ltc-comp-bar-fill` and
  `.ltc-sub-bar-fill` (400ms). `transform: scaleX()` with a
  `transform-origin: left` is the correct form.
- **Never `transform: scale(0)`.** Start from `scale(.9)`–`scale(.97)` with
  `opacity: 0`. Nothing in the real world appears from nothing.
- **Percentages in `translate()`**, not hardcoded pixels: `translateY(100%)` is
  the element's own height whatever its content.
- **`transform-origin` at the trigger** for popovers, dropdowns, menus and
  tooltips. **Modals and bottom sheets are exempt** — they are not anchored to a
  trigger.
- **Never drive a child's transform from a custom property on the parent.** It
  recalculates styles for every child.

## 5 · Transitions, not keyframes, for anything rapidly triggered

A toast, a toggle, anything a user can fire twice in a second: a transition
retargets from the current value, keyframes restart from zero and the second one
visibly jumps. `js/rz-toast.js` is the worked example, and
`tools/test-rz-motion.mjs` asserts `animationName === 'none'` on it.

CSS animation still wins for **predetermined** motion that must stay smooth while
the page is busy — it runs off the main thread, where a
`requestAnimationFrame` loop drops frames during load, script and paint.

## 6 · Exit the way it entered

A sheet that arrives from the bottom edge leaves through the bottom edge. The
symmetric path is what makes swipe-to-dismiss feel obvious rather than taught.

**Asymmetric timing where the user is deciding:** unmediated during the
deliberate phase (a drag tracks the finger 1:1, with `transition: none`), snappy
on the system response (release settles in 280ms on the drawer curve).

**Velocity decides a dismissal, not distance alone.** `js/rz-sheet.js` dismisses
on a flick over 0.55 px/ms from anywhere, or a slow drag past 40% of the height.
Distance alone makes a quick flick feel ignored.

## 7 · Reduced motion ships with the animation

Not as a follow-up. And it means **fewer and gentler, not zero** — a toast that
appears with no transition at all reads as a glitch.

`css/rz-article-dark.css` carries a **floor** for the editorial register: under
`prefers-reduced-motion: reduce` it narrows `transition-property` to the
non-moving properties (opacity, colour, border, shadow, fill, stroke) and sets
`animation: none`. Measured on `article-18.html`: transitions that move something
fall from **1180 to 9**.

Three namespaces are exempt **by name**, because their motion carries data
rather than decorating it: `.rz-diagram` / `[data-rz-diagram]`, `[data-rz-chart]`,
`.rz-scrolly`. An exemption not named there does not exist. The exemption is
proven with a seeded element rather than with current content, because the
living diagrams' own flow animation is already disabled under reduced motion by
an older targeted rule — so nothing in the corpus exercises it today.

## 8 · Pointer gating

```css
@media (hover: hover) and (pointer: fine) { .el:hover { transform: scale(1.02); } }
```

Touch fires a false hover on tap. Ungated hover motion is a defect.

---

## Components — use these, never hand-roll another

| need | module | notes |
|---|---|---|
| toast / notification | `js/rz-toast.js` → `window.RZToast` | `show/ok/warn/fault/info`, dwell pauses on hover and focus, stack of 3 expressed as transforms, message is `textContent` and never `innerHTML` |
| bottom sheet / drawer | `js/rz-sheet.js` → `window.RZSheet` | drag-to-dismiss with velocity, rubber-band upward, focus moved in, trapped, and returned to the opener; Escape closes ; `onClose` runs once on every close path. The Conventional trend (`js/rz-trend.js`) uses it on a phone (≤ 600 px, 88 % height) and adds NO motion of its own: the desktop trend modal and its 1–5 range keys do not animate (§1 frequency gate) |

**Why not sonner and vaul.** They are the references these are built against and
the right answer in React. This site is zero-build vanilla, so the principles are
ported rather than the packages — which is the standing instruction for
vanilla-JS repos here. Do not add React to use them.

Both self-inject their CSS, guard on `window.__rzToast` / `window.__rzSheet`, and
read the motion tokens above with literal fallbacks so they also work on a page
that does not load `css/rz-article-dark.css`.

---

### Motion kit (owner 2026-12-17, v3.135.0)

Owner: "Add these 10 high-craft transitions … spring physics and cubic-bezier easing, no instant jumps … Tailwind +
Framer Motion if available". The site is zero-build vanilla, so neither is used: `js/rz-motion-kit.js` ports the
principles (one module, `window.RZMotionKit`, self-injected CSS on the tokens above). Lab: `motion-lab.html` (noindex).

| # | hook | what moves | ingredients |
|---|---|---|---|
| 1 | `[data-rz-toggle]` role=switch | knob stretches with speed, squashes at the end | spring (0.45 s, bounce 0.25); track colour 200 ms `--rz-ease-out` |
| 2 | `[data-rz-hold]` | fill while held, drain on release | clip-path, hold linear (data-rz-hold-ms, 1.5 s), release 200 ms `--rz-ease-out`; Space/Enter hold too |
| 3 | `[data-rz-magnetic]` | button leans ≤ 6 px toward a mouse within 28 px | spring (0.5, 0.2); only `(hover: hover) and (pointer: fine)`; **rejected pattern 4 in CLAUDE.md — lab only until the owner places it** |
| 4 | `[data-rz-seg]` radiogroup | leading edge first, trailing edge catches up | clip-path on one indicator; leading spring (0.3, 0.15), trailing (0.5, 0.1) |
| 5 | `[data-rz-skeleton]` + `RZMotionKit.reveal()` | each real part flies from its skeleton block | WAAPI FLIP 280 ms `--rz-ease-in-out`, 40 ms stagger; shimmer off under reduced motion |
| 6 | `[data-rz-progress]` + `RZMotionKit.progress()` | label steps aside, button surface becomes the bar | scaleX spring (0.5, 0): never shows more than done |
| 7 | `[data-rz-menu-trigger]` | menu grows from the click point | transform-origin = pointer, scale .96 → 1 + opacity 200 ms in, 150 ms out; keyboard open instant, focus first item |
| 8 | `[data-rz-search]` | icon opens into the field | clip-path 200 ms `--rz-ease-out`; keyboard open instant; Escape clears and closes |
| 9 | `[data-rz-slider]` role=slider | thumb tilts with drag velocity (≤ 18°) | tilt spring (0.4, 0.25); arrow keys move the value without tilt |
| 10 | `[data-rz-heart]` | liquid rises, the surface sloshes and settles | level spring (0.6, 0.2), slosh amplitude (0.9, 0.3), wave loop runs only while sloshing |

Springs: (duration, bounce) → k = (2π/d)², c = (1 − bounce)·4π/d, mass 1 (damping ratio = 1 − bounce, never above 1).
One rAF loop runs only while a spring moves (measured: kit work < 4 ms a frame, 0 frames when idle). Gate
`node tools/test-rz-motion-kit.mjs` (K0–K14, 92 checks; desktop browser launched with hover/fine-pointer settings,
because headless Chrome otherwise reports `hover: none`). It failed first on a real defect: the menu measured its
origin on the scaled closed box and missed the click point by 3 px.

### Owner exception 2026-11-19 — cockpit primary CTA

"on hovering, change the text to something that feels like a win, and animate the send icon in a loop transition where the plane flies away and repeats". Only while hovered or focused: ring rotation through a registered `@property` angle, ~4 s linear; plane
loop ~1.4 s (transform + opacity, clipped); label swap opacity + translateY ≤ 6 px on the `--rz-dur-*` /
`--rz-ease-*` tokens. Reduced motion: no rotation, no loop, instant label swap. Pressed: the lift collapses, no ring.
Touch (no hover): rest label only. A keyboard shortcut never triggers it. Gate: `tools/test-conv-shell.mjs` C4.

## Never ship

| never | instead |
|---|---|
| `transition: all` | name the exact properties |
| `transform: scale(0)` entrance | `scale(.95)` + `opacity: 0` |
| `ease-in` on a UI element | `var(--rz-ease-out)` |
| a built-in `ease-out` on a deliberate animation | `var(--rz-ease-out)` |
| animation on a keyboard shortcut or a 100+/day action | no animation |
| a UI duration over 300ms with no reason | 150–250ms |
| `transform-origin: center` on a trigger-anchored popover | the trigger's origin (modals and sheets exempt) |
| keyframes on a toast, toggle or rapidly-triggered element | CSS transitions |
| animating `width`/`height`/`margin`/`padding`/`top`/`left` | `transform` / `opacity` |
| ungated `:hover` motion | `@media (hover: hover) and (pointer: fine)` |
| a missing `prefers-reduced-motion` variant | a gentler one, not zero |
| everything entering at once | a 30–80ms stagger |

## Gate

```bash
node tools/test-rz-motion.mjs --strict
```

39 assertions, every one reading a **computed value out of a real browser after a
real interaction** — never a class name or a source string. It covers both
components in both motion preferences, including a pointer-driven drag.

Proven to fail before it was trusted: seeding `transition: all 500ms ease-in`,
a `scale(0)` entrance, and removing the sheet's `rz-dragging` class produced 12
failures naming each defect. A gate nobody has seen fail is a gate nobody should
believe.

## Conventional BMS pages (owner R183, 2026-11-21, PRD-CONV-BMS-MOTION)

"polish more effect2 animasi semuanya". Motion on the eight cockpits carries state; nothing decorative was added.
Shared module: `css/conv-motion.css` + `js/conv/motion.js` (`window.RZConvMotion`), Web Animations carry the id `cvm-…`.

| Moment | Motion | Keyboard / reduced |
|---|---|---|
| A point WORSENS (ok → warn → alarm) | colour crossfades on `--rz-dur-menu` (200 ms; 240 ms until v3.138.12); `RZPointStatus.apply()` sets `data-pt-arrive` 900 ms: a 1 px ring closes from 5 px onto the number once, the glyph fades in | improving = crossfade only; reduced = 120 ms colour, no ring |
| Trend dialog, opened / closed by the pointer | scrim + panel fade, panel from `scale(.97)`, 200 ms in, 160 ms out, retargets when reopened mid-exit, the leaving dialog takes no clicks | Enter / t / `#trend=` open and Escape close stay instant (§1); reduced = opacity 120 ms |
| Equipment modal (`RZConvModal`), pointer | same as the trend dialog (`dialogIn` / `dialogOut`) | keyboard instant |
| Press on any HTML control in the cockpit root | `scale: .97` (the individual property, composes with a control's own transform), 120 ms; `motion.js` appends `scale` to a page's own transition list on the first pointerdown | reduced = none |
| Data hall inspector content swap | body fades + rises 4 px, first 6 blocks 30 ms apart, 200 ms | reduced = opacity |
| Plan ↔ Air path, floor-plan selection ring (pointer) | opacity 160 ms in place | keyboard selection instant |
| The page arrives | the first screen's blocks, 240 ms, 40 ms stagger, ≤ 8, done ≤ 600 ms, once, when the sign-in gate clears | reduced = opacity 160 ms, no stagger |

Never on these pages: a loop, pulse, blink or glow (pipe flow and rotors in `js/conv/vfx.js` are process motion and
stay), a count-up or number roll, a chart line drawing itself, an animated mode switch (temp / power recolour at once).

Found by the gate: Enter on a number inside a basis tile opened the trend AND the tile's basis drawer (v3.82.0);
Escape closed the trend and left the drawer over the page. The trend's keyboard listener is now capture + stop, like
its click. Gate `tools/test-conv-motion.mjs` MO1–MO7, 360 checks on 8 pages × both motion preferences, red on v3.83.0
(129 findings) and on a seeded `transition: all 500ms ease-in` / `scale(0)` / `infinite` (MO7, 5 findings).

## Conventional BMS — the running plant (owner R184, 2026-11-21, PRD-CONV-BMS-LIVE)

Process motion is continuous and that is allowed here, because it is a reading, not decoration: it exists only on a
thing that runs, its speed is a process value, and it stops off screen and under reduced motion.

- Flow: a running line carries 1.8 px slugs (dash 5 × 11) inside a 2.8–3.6 px tube of its medium; slugs are the medium
  lifted 45 % toward the ink, the tube the medium deepened 20 % toward the surface. Speed: `RZConvVfx.dashSeconds`.
- Electrical current: ink dots (0.1 × 15.9, 2.4 px) on the green energised conductor.
- Insulated chilled water: the aluminium jacket takes the CHW tone only while the line runs.
- Data hall: supply air along every cold aisle from both galleries, exhaust along every hot-aisle cap; 1.4 s per period
  at mean row heat, faster for hotter rows (0.6–3 s); no supply from a gallery end whose nearest CRAH is off.
- Network: UP links carry round packets (0.1 × 11.9, 3 px), 0.6 s per period at full load to 2.4 s at ≤ 25 %; standby
  links never move.
- A sheet too large to repaint every frame never steps the sheet itself fast: every step repaints the whole drawing
  (chiller: ~60 ms a step). Its running flow moves on a separate thin SVG layer laid over the sheet (copies of the flow
  lines, same computed stroke and speed), stepped at 24 Hz by writing the dash offset of the copies in view only;
  the sheet's own flow lines are hidden. Rotors may stay on a 3 Hz sheet clock.
- Never: glow, blur, drop shadow, particles without a process value, a moving mark on a stopped line.
- Gate: `tools/test-conv-live.mjs`. Styles: `css/conv-live.css` (after `conv-vfx.css` and `conv-motion.css`).

## DC AI hall floor rotors (PRD-DCAI-HALL-DEPTH A4, v3.103.0)

- One rotor per fan-wall module and per CDU, in the 2D top view only. In 3D the fan sits on a projected face, where a
  screen-space rotation would be false. Rotors are opt-in: `floor-plan.js` `opts.rotors`, so the Conventional hall
  is unchanged.
- Period = T_ref / (speed / 100). T_ref is 1.0 s for a fan and 0.8 s for a pump. Speed is the engine's
  `crah_fan_speed_pct` or `cdu_pump_speed_pct` (dcai-engine 1.7.0). A rotor whose quantity changes changes its period.
- Standby or 0 % means still (`data-turning="0"`). Reduced motion means every rotor is still. The Drawing view and
  another cockpit tab hide the floor, so 0 animations run. An off-screen floor pauses (`.fp-offscreen`).
- One CSS keyframe (`fp-rot`). No JS loop and no per-tick repaint. Measured at 1440: +0.15 s main-thread time per
  5 s idle over the same floor without rotors (3.86 → 4.01 s).
- Gate: `test-dcai-hall-views` M1 (one rotor per unit, period within 1 % of T_ref / speed, standby still) and M2.
- Air paths (v3.104.0, Amendment 3 D6) move only in the lenses that read them: Thermal and Cooling
  (`opts.airModes`). Status, Power and Layout draw no air, so no animation runs there. Gate HV-M3.
- An alarm never moves anything (Amendment 3 D3). A unit in warning or alarm changes colour and gains a flag. Its rotor
  keeps the engine speed.

## Homepage choreography (owner R102–R104, 2026-11-09, v3.35.5)

"Animasi motionnya sangat2 kurang payah. Cari inspirasi" / "klik cards lgsung flip … flipnya kaku". Built after the
owner's echo reference and Emil Kowalski's enter recipe; all on `index.html`, all once, all transform / opacity (and a
blur on the section title only):

| Moment | What moves | Timing |
|---|---|---|
| Section enters (below the fold only) | eyebrow rule draws from the left; title sharpens out of a 6 px blur; lede, then the content items on a 70 ms stagger; the light layer behind the section (`.dp-light`, a real element since v3.35.7) fades up | 600–900 ms, `cubic-bezier(0.23, 1, 0.32, 1)`; light 1400 ms |
| Employer card turns (click, Enter) | both faces rotate on the spring `linear()`; the card rises (translateY −6 px, scale 1.035 at 45 %), the turning face casts a shadow and a glare band crosses it (`.emp-glare`, painted only while turning); the back's facts arrive on a 60 ms cascade from 420 ms | 800 ms turn, facts 460 ms `cubic-bezier(0.23, 1, 0.32, 1)`; reduced motion: opacity swap, no lift/glare/cascade |
| Card hover (homepage) | the bottom glow grows (`--glow-h` 130 → 210 px), border colour; never a transform | 520 ms `cubic-bezier(0.23, 1, 0.32, 1)`, hover-gated |
| Light layer (`.dp-light`) | hidden since v3.50.0 (R119: one page field replaces the per-section light; `test-index-micro.mjs` M5 asserts none is drawn). Scroll motion is R121's (GSAP, `js/rz-index-motion.js`) | reduced motion: still |
| Copy button | copy icon crossfades to a check, in the light's blue | 160–220 ms |
| Result bars | grow from 0 to their value | 600 ms, 60 ms row stagger |
| Employer card click (anywhere on the card) | both faces turn in 3D (front 0→180°, back −180→0°), the card dips to 0.965 and a shade crosses each face mid-turn; the height follows the shown face | 800 ms damped spring as `linear()` (ζ 0.78, ~2 % settle, no bounce); height 500 ms |

Reduced motion: no section is armed, the flip is a 180 ms opacity swap, bars render full. Without JS nothing is hidden.
Gates: `tools/test-index-depth.mjs` D11 + D14, `tools/test-index-r079.mjs` L2 (mid-turn 20–170° at 150 ms, keyboard path,
small icon button, reduced motion = no rotation). Both proven red on v3.35.3 (10 + 6 failures).

## R121 homepage motion (mock v3.50.0, live on index.html since v3.54.0)

Owner request (via peer, 2026-11-11): cinematic motion on the homepage with Lenis 1.3.27 and GSAP 3.15.0
(ScrollTrigger, SplitText), mock first. The owner approved the mock on 2026-11-13 ("Put on index"): `index.html` loads
`js/rz-index-motion.js` and the libraries pinned to exact versions on jsdelivr; the mock page is removed. The R103
IntersectionObserver choreography (`.rv-armed`, title blur) is retired; `test-index-depth` D14 now asserts the GSAP reveal
(hidden before entry, every item visible and settled 1.8 s after, reduced motion = 0 tweens and nothing hidden).

- Lenis smooth scroll only when `(pointer: fine)` and `(hover: hover)`; phones keep native scroll.
- Hero name rises word by word; each section's eyebrow, title, lede and items rise once at 85 % of the viewport;
  employer cards rise as a batch; the portrait drifts 4 % slower than the page (scrubbed). One curve (`expo.out`).
- `transform` and `opacity` only. Nothing is pinned (the owner rejected the pinned Hub "Stage" on 2026-10-16: "terkunci scroll").
- While the script runs it disables the CSS `.fade-in` transitions (`html.rzm`), so two systems never move the same
  element. The override sets opacity and transform WITHOUT `!important`, so GSAP's inline values win: with `!important`
  the case cards (also `.fade-in`) never animated.
- Every reveal ends with `clearProps: 'transform,opacity,visibility'`. An inline transform left behind beats a class
  transform: the employer card's flip (rotateY on a class) stopped turning, and `test-index-micro` F2 read its back facts
  at 0.00 until the props were cleared.
- Reduced motion: no Lenis, 0 tweens. No JS or a failed CDN: everything stays in its final state.
- When the script runs after the first paint, anything already on screen stays as it is. Without this the name was
  painted, hidden and then raised again, and the gate counted 26 drops.
- Gate: `tools/test-index-motion.mjs` T1–T8b on index.html (T7 compares against the same page with the motion scripts
  blocked). Red on the pre-R121 index (T1–T3). T8 is red when the
  first-paint check is removed.
- "Already seen" is a first frame, not a paint entry. Chrome records the paint entry on presentation feedback, which
  lags the frame by hundreds of ms on a busy machine: v3.51's gate saw the hero words drawn, then hidden by the split
  (21 drops). The page sets `data-rzm-frame` on `<html>` from an inline `requestAnimationFrame` in `<head>`, and the
  motion script counts that mark as painted. T8b runs T8 with paint entries hidden and the CDN scripts held 800 ms:
  68 drops before the mark, 0 after.
