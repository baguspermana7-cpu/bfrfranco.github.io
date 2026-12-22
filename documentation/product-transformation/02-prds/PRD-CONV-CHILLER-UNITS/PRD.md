# PRD-CONV-CHILLER-UNITS: temperatures with degree signs, differences in K, simulated values marked

Source row **D9** (`standarization/Audit result/CONV_TOTAL_AUDIT_2026-11-16.md:163`). The row lists four defects in
the chiller loop dialog: values without the degree sign ("8.3 C"); simulated pump values not marked SIMULATED; no
traceability marks; and a secondary supply colder than the primary. Drafted 2026-12-22 on cp20.

## 1. Measurement (b7f0a04ac, 1440, authorised state)

- **Secondary colder than primary: fixed in v3.66.0.** `LOOP_T1_MIN = CHWS` (comment "D9", `chiller-plant.html:1161`).
  Not re-broken.
- **Degree sign.** `conv.tu()` returned "C" / "F", and 21 call sites print it. Visible on the page: "19.4C", "35C",
  "kChws 19.4 C", "kChwr 27 C", "kDt 7.6 C". The loop dialog showed 7 more: "19.4C", "27.1C", "27 C",
  "4.8 / 3.8 C", "18.1 C", "74 C".
- **Differences printed as temperatures.** The dT KPI, the dialog dT and superheat / subcool are temperature
  differences. They printed "C" / "F". In SI a difference is K.
- **IP bug.** With IP units the oil temperature stayed "74 C". `${mtx.oil} C` was never converted.
- **Trace.** The dialog's 17 value cells carried 0 `data-rz-sim`, 0 `data-basis-param` and 0 authored bases. The
  refrigeration cycle, the secondary loop and the pump mechanicals are simulated (`AUTHORED_MECHANICAL_BASIS`). The
  primary CHWS / CHWR and the per-machine compressor input are engine values.

## 2. Decisions

1. `conv.tu()` returns "°C" / "°F". The two call sites that prepended their own "°" drop it.
2. New `conv.du()` returns "K" / "°F" for a difference. The dT KPI, the dialog dT and superheat / subcool use it.
3. The oil temperature is converted with `conv.t()`. "Comp Load / Oil Temp" becomes two rows, because their sources
   differ.
4. Every dialog row names its source:
   - simulated values carry `data-rz-sim`, with the same visible SIM mark as the inspector;
   - "Primary CHWS / CHWR" carries `data-basis-param="cooling.chws_c"`;
   - "Comp Load" carries `cooling.chiller_input_per_machine_kw_e`;
   - "Forced Fault" is an authored page state.
   "Branch flow ref (calculated)" becomes "Branch flow ref" with a SIM mark. It is the simulated branch flow, as the
   tile above it already says.

## 3. Laws (`tools/test-conv-chiller-units.mjs`)

- **CU1**: in SI and IP, no visible text on the page or in the open dialog prints a number followed by a bare C or F.
- **CU2**: the dT KPI, the dialog dT and superheat / subcool read K in SI and °F in IP.
- **CU3**: in IP, nothing in the dialog stays in °C.
- **CU4**: every dialog value cell has one of:
  - a `data-basis-param` that resolves in `data/conv-parameters.json`;
  - `data-rz-sim` with a visible SIM mark;
  - an authored basis.
  The primary CHWS / CHWR row is `cooling.chws_c`.
- **CU5**: for loops 1–4, the secondary supply is at or above the primary CHWS.
- **CU6**: 0 page errors.

## 4. Executed (v3.145.1)

- Red at b7f0a04ac: CU1 failed for 5 page texts and 7 dialog texts in each unit system. CU2 failed for the KPI, the
  dialog dT and superheat / subcool. CU3 failed with "74 C" in IP. CU4 failed for all 17 rows and the CHWS row.
- Green: `PASS conv chiller units — CU1-CU6`.
- Screenshots read: the dialog in dark at 1440 and light at 390. SIM marks match the inspector. The modal stays dark
  in the light theme, as it did before this change.
