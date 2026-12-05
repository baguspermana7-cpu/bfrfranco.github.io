# PRD-DCAI-HALL-DEPTH — Amendment 13: the dashboard rails: a state is bound and coloured, a number is neutral

Follow-up of Amendment 12 (ledger DCAI-L26, left open). Own audit, 2026-12-05, on v3.118.2.

## 1. What is wrong

| where | measured | why it is wrong |
|---|---|---|
| Right rail, Safety: Fire/VESDA, EPO, Leak Detect | the words Normal, Armed, Clear are typed in the markup, green, with no id | during a simulated suppression release the left rail and the fire banner change and these three stay "Normal / Armed / Clear". A status that cannot change is not a status. |
| Left rail, Safety: `#sbFire`, `#sbEpo`, `#sbLeak`, `#sbInAlarm` | in alarm the script sets class `vr`; `.vr` has been the text colour since v1.20.2 | an alarm is drawn like any number. |
| Fire word `ARMED Zxx` (suppression armed, after the confirmed fire) | rail class regex and the status bar rule test `ALARM|DISCHARGED|LOCKOUT` only | at the armed stage the rail is green and the status bar's Critical count does not include the fire. The fire is confirmed before the system arms. |
| Both rails, 56 of 69 values and 11 heading dots | green, amber, cyan, slate through `.vg/.vo/.vc`, inline `color:` and inline dot backgrounds | none is a state (rack counts, kW, °C, a product name). The Safety heading dot is red at rest. |

## 2. Decisions

1. The right rail's three safety rows get ids (`dkFire`, `dkEpo`, `dkLeak`) and are written by
   `fire-workstation.js renderSidebar()` with the same words as the left rail.
2. State is an attribute: `data-state` = `ok`, `warn` or `crit` on the nine fire rows of the left rail and the three
   of the right rail. CSS colours only `[data-state]`: green, amber, red. The colour classes leave the rails.
3. Fire state: `crit` for ALARM, ARMED, DISCHARGED, LOCKOUT; `warn` for any other non-normal word (PRE-ALARM);
   `ok` for NORMAL. The status bar's `rules()` counts the same four words as critical.
4. Every other rail value is drawn in the text colour. Heading dots are one grey.
5. Network words (All Up, Online, Active) stay as text in the text colour: the page has no network state model,
   so they must not carry a state colour. The left rail already declares them authored.
6. No new visible text, no layout change.

## 3. Laws and proof

| law | check |
|---|---|
| RS1 at rest the right rail's three safety rows read the left rail's words and carry `data-state="ok"` | `tools/test-dcai-dash-rails-state.mjs` (red on 465d7e0e8) |
| RS2 a suppression release walked tick by tick: at ARMED and at DISCHARGED both rails read the workstation's word, are `crit` in a red hue, and the status bar's Critical count is one more than at rest; stopped, both are `ok` | same (red on 465d7e0e8; mutation of the bar rule: "ARMED: the status bar reads Critical 1, want 2") |
| RS3 dark and light: every rail value without `data-state` and every heading dot is neutral (channel spread ≤ 40) | same (red on 465d7e0e8: 56 of 69) |
| RS4 0 page errors; fire runtime gate, dashboard gates and the full gate sets stay green | gates |
| RS5 the dashboard is read at rest and during a release | screenshots |

## 4. Not done

- No network state model is added. The three network words stay authored text.
- Personnel and Last Entry stay simulated readouts (now neutral).
- The hall still rests at Critical 1 from the CDU duty margin rule (see Amendment 12).
