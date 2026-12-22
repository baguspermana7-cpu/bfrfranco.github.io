# PRD-COCKPIT-LIGHT-GATE: the sign-in gate of an instrument cockpit follows the theme

Source rows **U1, U2 and U3** (plan WP F-4). Re-proven on 2026-12-22 on cp19 a89dba78d with axe `color-contrast`.

## 1. Measurement

| row | state |
|---|---|
| U1 | **Open.** dc-conventional, signed out, light theme: the body is light, but the sign-in panel stays #121316. Its light-theme ink gives the title 1.26:1, the labels and legal line 2.45:1, and the sub-line 3.9:1. The public PRD and Manual links show dark ink on the dark scrim at 1.25:1. The same scrim affects datahallAI (PRD and Manual at 1.21:1), and its error line is 2.42:1 at 390. |
| U2 | **Closed in v3.117.29.** `ict.html` `--text-mute` is #8090a6 (4.78:1 or more). axe finds 0 nodes on ict in both themes at 1440 and 390. |
| U3 | **Closed in v3.117.29.** `.rz-bms-inspector-empty` uses `--rz-bms-text-dim`. axe finds 0 nodes on chiller-plant in both themes at 1440 and 390. |

The U1 cause is in `css/rz-cockpit-instrument.css`. Its header says the file "activates ONLY when … NOT light mode". But
15 auth-chrome selectors (`.rz-modal`, `.rz-user-dropdown`, `.rz-dd-badge`, `.rz-user-avatar`) had no
`:not([data-theme="light"])`, so they beat auth.js's own `[data-theme="light"] .rz-modal` rules.

## 2. Decisions

1. Scope the 15 selectors `:not([data-theme="light"])`. Dark theme is unchanged.
2. In light theme the gate scrim is light, rgba(240,244,248,.92). The lifted PRD and Manual links, dark ink on the
   bar face, read above it. The modal error line is #b91c1c. Both rules are scoped to the instrument register, so
   auth.js and its `.min` twin are not touched.

## 3. Laws (`tools/test-cockpit-light-gate.mjs`)

- **LG1** static: every auth-chrome selector in the register sheet is scoped to a theme.
- **LG2** browser: 10 cockpits signed out, light and dark, at 1440 and 390 (40 states). axe `color-contrast` finds
  0 nodes.
- **LG3** browser: in light theme the sign-in panel luminance is above 0.8 and the scrim luminance above 0.5. In dark
  theme the panel luminance is below 0.1.

## 4. Executed (v3.142.1)

Red: LG1 ×15, and LG2 and LG3 ×10 (dc-conventional ×6, datahallAI ×4). Green: `PASS cockpit light gate — LG1 + LG2-LG3:
40 page states (light + dark, 1440 + 390), 0 contrast failures`. The light and dark screenshots of the
dc-conventional gate were read.
