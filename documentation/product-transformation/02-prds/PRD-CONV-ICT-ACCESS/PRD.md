# PRD-CONV-ICT-ACCESS: the access layer states what the basis knows

Source row **E-H7** (`standarization/Audit result/CONV_EXECUTION_PLAN_2026-11-16.md`): "ICT access layer sized for
~20 racks, not 2,000". Re-proven 2026-12-22 on 468077b74.

## 1. Measurement

| where | what it showed |
|---|---|
| `ict.html` `NETWORK_CAPACITY_BASIS.access` | `installedSwitches: 20, usableSwitches: 20, survivableSwitches: 19` (typed) |
| Capacity summary | "20 Access Switches · installed inventory" |
| Hall access nodes | "ToR 01-05 · Hall A" … "ToR 16-20 · Hall D", each "5 / 5 UP" (typed) |
| Fabric status chip | "20 ToR UP" |
| Bases line | PUE typed `<b>1.45</b>` beside engine-fed IT and facility values |

The campus has 2,000 rack positions (500 per hall). Five switches per hall means 100 racks per switch. The same page
and `manual/ict.html` already say that the governed study fixes **42 logical access groups per hall** (up to 12 racks
each), and that the physical switch count, dual-ToR policy, port count and optics wait for an approved network brief.
The page contradicted its own manual by printing 20 installed switches with an UP state.

## 2. Decisions

1. No physical access-switch count is shown, because none exists in the basis. A first draft printed 168 switches
   (one per group). It was withdrawn before shipping: that is an invented inventory, and the manual says plainly that
   a group is not a switch.
2. The access layer shows the logical groups: one node per hall, "Access · Hall A", "42 groups". The fabric chip
   reads "168 access groups". The node's modal says "Physical switches: not defined: pending an approved network
   brief".
3. The duplicate "Access Switches" card is removed. The "4-Hall Study Access 42 groups/hall" card stays, with its
   note "max 12 racks/group · physical switch topology pending".
4. The Bases line PUE comes from `CONV_CALC.snapshot.site.pue`.

## 3. Laws (`tools/test-conv-ict-access.mjs`)

- **IA1** static: no `installedSwitches` / `usableSwitches` / `survivableSwitches` key and no typed "ToR nn-nn" range.
- **IA2** browser: one access node per hall (A to D), each "<g> groups" with g = ceil(racks per hall / 12). No page
  text claims access switches ("ToR nn-nn", "ToR UP", an "Access Switches" card). 0 page errors.
- **IA3** the Bases line PUE equals the engine value; the source does not type `<b>1.45</b>`.

## 4. Executed (v3.142.1)

Red on 468077b74: 6 findings (IA1 ×2, IA2 ×3, IA3). Green: `PASS conv ICT access — IA1, IA3 + IA2-IA3 browser: 168
logical access groups (42 per hall), physical switch count pending, PUE from the engine`. Unchanged and green:
`test-ict-operator-architecture`, `test-conv-ict-modal` (290 checks), `test-conv-ict-text-clear`,
`test-ict-datahall-operator-runtime`, `test-conv-net-modal`, text budget (ict 300 words). The fabric row was read on a
1440 px screenshot.

Row status: **PARTIAL**. Plan E-5 Law 1 (access ports ≥ racks × ports per rack under a declared oversubscription)
needs a network brief with ports per rack, oversubscription, dual-ToR policy and optics: owner data. Law 2 is closed by
section 5.

## 5. Row E-L1: rack counts above the installed positions

`racks.at_6kw / at_8kw / at_10kw` = IT ÷ 6, 8 or 10 kW = 5,000 / 3,750 / 3,000. The campus has 2,000 positions.
The ICT Bases line printed "3,750 rack-equivalents @ 8 kW", and the dc-conventional Tech Spec B.4 printed "At 6 kW/rack
5000 racks", which reads as an inventory.

- **Decision.** The engine keeps the fields (`test-conv-calc` checks the arithmetic). No page prints them. The ICT Bases
  line shows "2000 rack positions · 15.0 kW each" (`campus.racks_total`, IT ÷ positions). Tech Spec B.4 becomes
  "Rack density": installed positions, IT per position at the current load, and the design average
  (`campus.rack_design_avg_kw` 20 kW). Its note says why an equivalent count is not shown. `manual/ict.html` follows.
- **IA4.** Static: neither page prints a rack-equivalent count. Browser: every rack number in the ICT Bases line equals
  `campus.racks_total`. Red on the pre-change pages (2 static findings). `test-ict-operator-architecture` and
  `test-conv-document-parity` now require the positions wording and forbid "3,750 rack-equivalents". The B.4 table was
  read on a render.
