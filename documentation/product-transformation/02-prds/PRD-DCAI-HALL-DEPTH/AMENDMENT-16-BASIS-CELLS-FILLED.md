# PRD-DCAI-HALL-DEPTH — Amendment 16: every basis cell shows its engine value; no panel is drawn empty

Own audit, 2026-12-08, on v3.122.0 (a3f000239). Every DC AI tab at 1440 and 390 px was opened in turn; every visible
leaf element reading "—" was listed 300 ms after entry and again 4.5 s later, then every `[data-basis-param]` cell on
the page was compared with its engine value.

## 1. What is wrong

| where | measured | why it is wrong |
|---|---|---|
| Rack Architecture, "Rack density & platform study" summary: Rack IT / hall (`#rdItHall`), Gross IT density (`#rdDensity`) | both read "—" at 300 ms, at 4.5 s and forever, at 1440 and 390 px. The engine publishes `power.rack_it_hall_kwe` = 62,480 kW and `geometry.it_density_kw_per_m2`; the left rail and the Room Layout rail show the same two ids filled | the two cells carry `data-basis-param` but not `data-dcai-fill`, so the page's one fill pass skips them. A capacity summary with two blank numbers reads as "not computed". |
| Rack Architecture, platform study detail (`#platformStudyDetail`); Alarms & Events, record detail (`#alarmDetail`) before a row is chosen | a 72 px grey panel with a border and nothing in it, at 1440 and 390 px | the page's declutter pass (`hmi-v2.js declutter()`, owner rule "less visible text") hides every caption and eyebrow; these two boxes held nothing else. An empty panel reads as a failed load. |
| Gate scope | 1,041 basis cells on the page; no gate asks whether a cell with a non-null engine value is filled | the two blanks shipped with every gate green. |

The same audit found no other cell that is blank on entry and filled later (the Data Hall case was fixed in
Amendment 15), and these blanks that are correct and stay:

- `design.planes.p19_cop_liquid_path` in the dashboard's engine basis index: the engine value is `null` (the liquid
  path runs on free cooling, so there is no liquid-path chiller COP). "—" is the honest reading.
- Fire points table, "Means" column: "—" for a point that has no release means (detectors, call points).
- Alarm history, "First out" column: "—" for an event that was not the first out of its burst.

## 2. Decisions

1. `#rdItHall` and `#rdDensity` get `data-dcai-fill` with suffixes " kW" and " kW/m²", the same markup as the rail
   cells bound to the same ids. No new text, no layout change.
2. A detail box (`.rz-ops-detail`) that has a hidden child and no shown child is not drawn (CSS `:has`). A box that
   holds only its own text has no element child and stays: the first version of the rule hid the fire C&E summary
   (and with it the interlocks sheet DH-F-103 mounted beside it); `test-dh-drawings` F10 caught it. Once the reader opens an
   alarm record, the box shows it as before. No text comes back.
3. New gate `tools/test-dcai-basis-cells-filled.mjs`. After every tab has been opened, every `[data-basis-param]`
   cell reads a value unless its engine value is `null`; and on every tab, nothing that reads "—" 300 ms after entry
   is filled later (the Amendment 15 failure, for every tab, not only the Data Hall).

## 3. Laws and proof

| law | check |
|---|---|
| BF1 at 1440 px, after all tabs are opened: every `[data-basis-param]` cell whose engine value is not `null` does not read "—" | `tools/test-dcai-basis-cells-filled.mjs` (red on a3f000239: `#rdItHall`, `#rdDensity`) |
| BF2 the Rack summary equals the rail: `#rdItHall` = `#sPit`, `#rdDensity` text = the Room Layout rail's IT density cell | same gate |
| BF3 at 1440 and 390 px, on every tab: 0 leaf cells read "—" at 300 ms after entry and a value at 4.5 s | same gate (red on 64f47bfe1: `#kG`, `#kD`, `#kW` at 390 px) |
| EP1 at 1440 and 390 px, on every tab: no painted box (background or border, ≥ 40 × 24 px) shows nothing | same gate (red on a3f000239: `#platformStudyDetail`, `#alarmDetail` at both widths) |
| EP3 at 1440 and 390 px, on every tab: no detail box that holds its own text or a shown child is hidden | same gate (red on the first version of the rule: `#fireCauseEffectSummary` at both widths) |
| EP2 an alarm record opened from the history shows in `#alarmDetail` (the box is drawn again with its fields) | same gate |
| BF4 0 page errors | same gate |
| BF5 nothing else moves: DC AI gate set, conv gates, screenshot of the Rack summary read | release gates, screenshot |

## 4. Not done

- `p19_cop_liquid_path` stays "—": its value does not exist on the adopted basis.
