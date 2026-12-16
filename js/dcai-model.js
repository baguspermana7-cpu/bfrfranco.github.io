/* ============================================================================
 * dcai-model.js — AUTHORED basis for the AI / HPC data-centre cockpit (GB300)
 * ----------------------------------------------------------------------------
 * This file holds LEAVES ONLY: every number here is typed by a person, carries a
 * `// source:` line and an evidence class, and nothing here is computed. All
 * arithmetic lives in js/dcai-engine.js, which reads this object and publishes
 * a frozen snapshot. The split is what makes the parameter registry honest —
 * the generator perturbs these leaves and records which published quantities
 * move, so "derived" is measured rather than asserted.
 *
 * WHY A NEW PAIR OF FILES
 * -----------------------
 * js/datahall-model.js + js/datahall-calculations.js are the GB200-era basis
 * (4 halls x 27 NVL72 domains x 132 kW = 14.256 MW). They are FROZEN — the ship
 * gate refuses any byte change to them — and tools/test-datahall-calc.mjs keeps
 * proving 57/57 that they still reproduce their own worked examples. The owner
 * asked for a 300-500 MW AI campus on the newest NVIDIA rack (2026-09-05), which
 * is a different basis, not a parameter change. ACCURACY_VALIDATION records the
 * GB200 pair as RETIRED the way conv-engine.js records the 1.85 MW hall.
 *
 * EVIDENCE CLASSES USED HERE (nothing may claim MEASURED — this is a simulation)
 *   PUBLISHED  — printed by the vendor / standard body, URL or document named
 *   ADOPTED    — an owner or project design decision, stated as such
 *   ASSUMED    — a textbook or mid-band engineering value chosen BEFORE the
 *                result was looked at; the softest inputs are flagged in-line
 *   STANDARD   — a physical constant or a code value
 *   LABEL      — a name, never a denominator (Rule 4)
 *
 * OWNER DECISIONS (2026-09-05, recorded in plan cheerful-cuddling-mitten.md)
 *   - IT 300-500 MW, four halls, NVL72-class racks at 100-140 kW or newer.
 *   - "500 MW" is RACK IT, not the total envelope -> it_envelope 'rack-only'.
 *   - "yang terbaik" on cooling basis -> warm TCS, DRY-ONLY heat rejection, so
 *     the WUE 0.00 the cockpit already displays becomes true.
 *   - "jangan dibuat-buat": nothing is tuned to reach a PUE. The PUE is whatever
 *     the declared terms produce, and the engine publishes the gap to target.
 *
 * Zero-build, ES5, no imports. window.DCAI_MODEL + module.exports.
 * ==========================================================================*/
(function (root) {
  'use strict';

  function deepFreeze(obj) {
    if (obj === null || typeof obj !== 'object') { return obj; }
    var keys = Object.keys(obj);
    for (var i = 0; i < keys.length; i++) {
      var v = obj[keys[i]];
      if (v && typeof v === 'object' && !Object.isFrozen(v)) { deepFreeze(v); }
    }
    return Object.freeze(obj);
  }

  var MODEL = {
    specVersion: 'gb300-500mw-2026-09-06',
    authority: 'Owner decisions 2026-09-05 (plan cheerful-cuddling-mitten.md, Track A) + NVIDIA GB300 NVL72 public page + DGX SuperPOD GB300 reference architecture',

    /* ------------------------------------------------------------------------
     * FACILITY SCALE
     * ----------------------------------------------------------------------*/
    facility: {
      // source: owner 2026-09-05 asked for four halls ("datahallnya dibuat 4 aja") and on
      //         2026-09-09 reopened it from the live drawing — "harusnya kan nggak sebanyak
      //         itu datahallnya" — then delegated the choice: "atur yang terbaik, super
      //         accurate". Eight, because four is not buildable and the engine's own numbers
      //         proved it twice over:
      //           FLOOR  880 racks (634 m2) + their aisles at the declared 3.1 m pitch
      //                  (1,288 m2) = 1,922 m2, which IS the whole hall — so the 108 CDUs
      //                  and 179 CRAHs this same model specifies had zero floor.
      //           AIR    35,509 kWth of air heat per hall is 2,677 m3/s; at a 2.5 m/s face
      //                  velocity that needs 1,071 m2 of fan wall against a 1,023 m2 total
      //                  hall envelope. The air could not pass through the room's own walls.
      //         Halving the hall population fixes both and changes no room dimension: the
      //         62 x 31 m hall is the right room for 440 racks. It also makes the 2N claim
      //         true — see distribution.transformers_per_hall_per_feed.
      // source: owner 2026-09-09 "atur yang terbaik, super accurate", against the floor and air
      //         arithmetic above. ADOPTED, superseding the 2026-09-05 count of four.
      halls: 8,
      // source: 440 = 20 rows x 22, and 22 is the RPP group the busway ampacity fixes
      //         (electrical.racksPerRppGroup). It divides by the 4-rack rail group so the
      //         fabric arithmetic stays integer, and 8 x 440 = 3,520 keeps the facility rack
      //         count and the 500 MW envelope exactly as they were. ADOPTED
      racksPerHall: 440,
      // source: NVIDIA GB300 NVL72 public page states no rack power. Bounds that ARE
      //         published: 8 power shelves x 33 kW = 264 kW installed (DGX GB300 RA
      //         "Power Shelves"); one Scalable Unit of 8 racks = 1.2 MW TDP incl. fabric
      //         (RA "DGX SuperPOD Architecture") = 150 kW/rack all-in. 142 kW sits inside
      //         both and is the figure the market quotes for the rack alone. ADOPTED —
      //         a design value, NOT an official rating. Owner asked for 100-140 kW or
      //         more advanced; this is the more advanced end.
      rackItKw: 142,
      // source: owner 2026-09-05 "at least 300MW-500MW". LABEL ONLY — the computed rack
      //         figure is 880 x 4 x 142 = 499.84 MW and THAT is the denominator (Rule 4).
      nameplateItMw: 500,
      // source: owner decision 2026-09-05 (AskUserQuestion): "500 MW = rack IT". ADOPTED
      itEnvelope: 'rack-only'
    },

    /* ------------------------------------------------------------------------
     * NVIDIA GB300 NVL72 — one rack is one NVLink domain
     * ----------------------------------------------------------------------*/
    gb300: {
      // source: DGX GB300 RA "Each DGX GB300 rack is built with 18 compute trays and 9
      //         NVLink switch trays" — PUBLISHED
      computeTrays: 18,
      nvswitchTrays: 9,
      // source: RA "72 GPUs in a single NVLink domain" per DGX GB300 rack system — one rack IS
      //         the NVL72 domain. The GB200 basis split a domain over 2 physical racks. PUBLISHED
      racksPerDomain: 1,
      // source: RA "Each compute tray contains two GB300 Superchips, and each Superchip
      //         has two B300 GPUs and one Grace CPU" — PUBLISHED (4 GPU + 2 CPU / tray)
      gpuPerTray: 4,
      cpuPerTray: 2,
      // source: RA "Each NVLink switch tray is equipped with 2 NVLink switch chips" — PUBLISHED
      nvswitchPerTray: 2,
      // source: RA "delivering a total bandwidth of 1.8 TB/s" per GPU (18 NVL5 links) — PUBLISHED
      nvlinkPerGpuGBs: 1800,
      // source: nvidia.com/en-us/data-center/gb300-nvl72 "130 TB/s" NVLink domain — PUBLISHED
      nvlinkDomainTBs: 130,
      // source: nvidia.com GB300 NVL72 page "20 TB" total GPU memory per rack — PUBLISHED
      gpuMemoryTbPerRack: 20,
      // source: RA "The compute tray integrates four ConnectX-8 NICs ... 800Gbps" — PUBLISHED
      cx8PerTray: 4,
      cx8Gbps: 800,
      // source: RA "one BlueField-3 NICs to support 2x400Gbps" (BF3240) — PUBLISHED
      bf3PerTray: 1,
      bf3Gbps: 800,
      // source: RA "six 5.5kW PSUs configured as N redundant and can deliver up to 33kW
      //         ... eight total power shelves in a single DGX GB300 NVL72 rack" — PUBLISHED
      powerShelves: 8,
      shelfKw: 33,
      psuPerShelf: 6,
      psuKw: 5.5,
      // source: BASELINE-DECISION.md (GB200 basis) "Liquid capture | 85%", carried over —
      //         the RA says GPUs/CPUs are liquid cooled and "other components are air
      //         cooled" but publishes no split. ADOPTED
      liquidCaptureRatio: 0.85
    },

    /* ------------------------------------------------------------------------
     * IT OUTSIDE THE RACK — the part "500 MW rack IT" deliberately excludes
     * ----------------------------------------------------------------------*/
    fabric: {
      // source: plan §A7 — 4 rails, QM3400 radix 144, leaf 1:1, 2:1 at tier 3 gives
      //         880 leaves + 660 spines + 220 cores = 1,760 switches/hall = exactly 2 per
      //         rack. ADOPTED topology.
      switchesPerRack: 2,
      // source: no vendor figure adopted; a 144-port 800G IB switch class draws 2-4 kW.
      //         4 kW is the CONSERVATIVE end. ASSUMED — the softest input in the electrical
      //         stack; it alone decides ~28 MW of the 539 MW total. Sensitivity published.
      switchKw: 4,
      // source: one management switch per fabric switch (RA: SN2201 OOB per rack + BMC
      //         ports). 150 W is a 1U management switch class. ASSUMED
      oobPerRack: 2,
      oobKw: 0.15,
      // source: storage + management nodes as a fraction of rack IT. 2% is a training-hall
      //         planning allowance, not a sized system. ASSUMED
      storageMgmtFraction: 0.02,
      // source: RA "enhanced port radix of 144 port for Q3400-RD Quantum-X800 switches". PUBLISHED
      leafRadix: 144,
      // source: leaf split 72 down / 72 up (1:1, non-blocking at the rack); spine 96 down / 48
      //         up (2:1 at tier 3). Plan §A7 adopted topology; the RA's own SuperPOD fabric is
      //         two-layer and does not reach this scale. ADOPTED
      leafDownPorts: 72,
      leafUpPorts: 72,
      spineDownPorts: 96,
      spineUpPorts: 48
    },

    /* ------------------------------------------------------------------------
     * THERMAL CHAIN — authored planes only; every other plane is derived
     * ----------------------------------------------------------------------*/
    thermal: {
      // source: owner decision "yang terbaik" 2026-09-05 -> warm TCS so the liquid path
      //         can run dry. The GB300 public page does not print an inlet envelope;
      //         40 C is ASHRAE W40 class. ADOPTED
      tcsSupplyC: 40,
      // source: BASELINE-DECISION.md (GB200) "35 / 45 C (delta-T 10 K)" — the delta is
      //         carried over; the level moved. ADOPTED
      tcsDeltaTK: 10,
      // source: CoolIT CHx1000 is rated 1,000 kW AT A 3 C APPROACH (coolitsystems.com/
      //         product/chx1000). The CDU sizing unit below IS that unit, so its approach
      //         is the plane's approach. PUBLISHED (for the unit) / ADOPTED (as the plane)
      cduApproachK: 3,
      // source: dry-cooler leaving-fluid approach to ambient dry-bulb. 3 K is a large
      //         finned-coil selection at design airflow. ASSUMED
      dryCoolerApproachK: 3,
      // source: Jakarta ASHRAE 0.4 % design dry-bulb class is ~34 C; the cockpit's own
      //         PDF already cites "Outdoor design wet-bulb (Jakarta) 28 C". ADOPTED —
      //         verify against the station table before Basis-of-Design sign-off.
      designAmbientDbC: 34,
      designWetBulbC: 28,
      // source: ASHRAE TC 9.9 A1 recommended upper inlet 27 C; contained cold aisle,
      //         2 K margin -> 25 C supply. ADOPTED
      airSupplyC: 25,
      // source: sensible CHW coil approach, no vendor coil selected. ASSUMED (same value
      //         and same status as conv-engine.js CHW_COIL_APPROACH_K)
      chwCoilApproachK: 6,
      // source: CHW design delta-T for a warm-water air path. ADOPTED
      chwDeltaTK: 8,
      // source: rack airside rise, contained aisle (conv-engine.js AIRSIDE_DELTA_T_K). ADOPTED
      airsideDeltaTK: 11,
      // source: facility (HTW) loop delta-T across the CDU plate HX. ADOPTED
      htwDeltaTK: 8,
      // source: condenser-water delta-T, dry-cooled condenser loop. ADOPTED
      cdwDeltaTK: 6,
      // source: evaporator and condenser refrigerant-to-water approaches. ASSUMED
      evapApproachK: 2,
      condApproachK: 3,
      // source: fraction of Carnot achieved by a modern centrifugal at design. ASSUMED —
      //         published machines land 0.5-0.6; this is the middle, chosen BEFORE any
      //         PUE was computed.
      carnotFraction: 0.55,
      // source: no real chiller runs above this at a warm evaporator; a ceiling so the
      //         Carnot expression cannot produce a fantasy COP on a 5 K lift. ASSUMED
      copMax: 12,
      // source: dry-cooler airside temperature rise across the coil. ASSUMED
      dryCoolerAirDeltaTK: 8
    },

    /* ------------------------------------------------------------------------
     * HYDRAULICS AND FANS — affinity-law inputs, not typed kW
     * ----------------------------------------------------------------------*/
    hydraulics: {
      // source: standard water properties at 40 C class. STANDARD
      waterRhoKgPerM3: 1000,
      waterCpKjPerKgK: 4.186,
      // source: 30 % PG in the TCS loop lowers cp and raises rho. ASSUMED fluid choice;
      //         property values are handbook (STANDARD).
      tcsFluidRhoKgPerM3: 1020,
      tcsFluidCpKjPerKgK: 3.9,
      // source: dry air at 30 C class. STANDARD
      airRhoKgPerM3: 1.16,
      airCpKjPerKgK: 1.006,
      // source: pump total head per loop class — TCS (short, in-row) 25 m; HTW and CHW
      //         (plant loops with plate HX / coils) 35 m; CDW (condenser) 30 m. ASSUMED
      tcsPumpHeadM: 25,
      htwPumpHeadM: 35,
      chwPumpHeadM: 35,
      cdwPumpHeadM: 30,
      // source: end-suction / split-case pump at design duty, 0.75. ASSUMED
      pumpEfficiency: 0.75,
      // source: IE3/IE4 class motor at 75-250 kW, 0.94. ASSUMED
      pumpMotorEfficiency: 0.94,
      // source: dry-cooler external static, axial fans, 150 Pa. ASSUMED — the SOFTEST input in
      //         the whole cooling model: across its credible 100-250 Pa range it moves PUE by
      //         ~0.03. Published as a sensitivity, never hidden.
      dryCoolerFanStaticPa: 150,
      // source: CRAH total static across coil + filter + containment, 250 Pa. ASSUMED
      crahFanStaticPa: 250,
      // source: EC plug / axial fan total efficiency, 0.65. ASSUMED
      fanEfficiency: 0.65,
      // source: EC fan motor + drive efficiency, 0.92. ASSUMED
      fanMotorEfficiency: 0.92
    },

    /* ------------------------------------------------------------------------
     * EQUIPMENT UNITS — counts are ceil(duty / unit) + a declared redundancy rule
     * ----------------------------------------------------------------------*/
    equipment: {
      cdu: {
        // source: coolitsystems.com/product/chx1000 — 1,000 kW @ 3 C approach, 1.5 LPM/kW.
        //         PUBLISHED (the only CDU in this model with a published flow rule)
        model: 'CoolIT CHx1000 (row CDU)',
        unitKwTh: 1000,
        publishedLpmPerKw: 1.5,
        redundancy: 'N+1 per hall',
        // source: the N+1 rule above as a count — one standby CDU per hall. ADOPTED
        redundantUnits: 1
      },
      /* PRD-DCAI-HALL-DEPTH Amendment 8 (A8a): the modulating control valve on a fan-wall CHW coil and on a CDU's
         facility-water side. The hall has no pipe-network model, so authority is taken as 1 (ideal installed curve). */
      controlValve: {
        // source: ASHRAE Handbook — HVAC Systems and Equipment, ch. 47 (valves): equal-percentage is the usual
        //         characteristic for a coil / heat-exchanger control valve. ADOPTED
        characteristic: 'equal-percentage',
        // source: common inherent rangeability of a globe / characterised ball control valve, R = 50. ASSUMED
        rangeability: 50,
        // source: no hydraulic network model in this engine; authority 1 (ideal installed curve) declared. ASSUMED
        authority: 1
      },
      crah: {
        // source: no vendor selection. 200 kW sensible is a large-frame CRAH class. ASSUMED
        model: 'Large-frame CRAH, CHW coil',
        unitKwTh: 200,
        redundancy: 'N+1 per hall',
        // source: the N+1 rule above as a count — one standby fan-wall module per hall. ADOPTED
        redundantUnits: 1
      },
      chiller: {
        // source: 4,000 kW class water-cooled centrifugal (Carrier 19DV range tops at
        //         4,044 kW per the GB200 basis Source-Sanity). ASSUMED unit size
        model: 'Water-cooled centrifugal, 4 MW class',
        unitKwTh: 4000,
        redundancy: 'N+1'
      },
      dryCooler: {
        // source: V-bank dry cooler, 1,000 kW class at 3 K approach. ASSUMED
        model: 'V-bank dry cooler, 1 MW class',
        unitKwTh: 1000,
        redundancy: 'N+1'
      },
      ups: {
        // source: 1,250 kW modular UPS frame; 2N A/B carried from the GB200 basis. ASSUMED
        model: 'Modular UPS, 1.25 MW frame, 2N A/B',
        unitKw: 1250,
        topology: '2N',
        // source: double-conversion efficiency at design load. ASSUMED
        efficiency: 0.965,
        // source: frames are selected so the design load sits at or below 80 % of the
        //         installed per-feed capacity — a sizing convention, not a PUE lever. The
        //         first engine run sized frames at 99.8 % loading, which no Basis-of-Design
        //         would accept; this is the input that was missing. ASSUMED
        designLoadingMax: 0.8,
        // source: battery runtime, usable depth of discharge, inverter efficiency. ASSUMED
        runtimeMin: 5,
        usableDoD: 0.8,
        inverterEfficiency: 0.95
      },
      transformer: {
        // source: 2.5 MVA cast-resin unit substation. ASSUMED
        model: 'Cast-resin unit substation transformer',
        unitMva: 2.5,
        // source: downstream distribution efficiency (transformer + busway + PDU). ASSUMED
        distributionEfficiency: 0.988
      },
      generator: {
        // source: the GB200 basis carried Cat 3516E at 2,750 kW; at 500 MW that is >200
        //         machines — the wrong class. A 4 MW MV set is the campus-scale class.
        //         ASSUMED unit; no model named because none was selected.
        model: '4 MW class MV diesel generator',
        unitKw: 4000,
        redundancy: 'N+2'
      }
    },

    /* ------------------------------------------------------------------------
     * ELECTRICAL BASIS
     * ----------------------------------------------------------------------*/
    electrical: {
      // source: BASELINE-DECISION.md (GB200) 400 V / PF 0.96 — carried. ADOPTED
      voltageLL: 400,
      powerFactor: 0.96,
      // source: LV distribution group = a quarter-row of 22 racks. 22 x 142 kW = 3.12 MW ->
      //         3,124 / (sqrt3 x 400 x 0.96) = 4,697 A, which one 5,000 A trunk carries. A
      //         half-row (44 racks, 9.4 kA) does not fit any LV busway; the plan agent flagged
      //         that gap on 2026-09-06 and this is the resolution. One row IS one group:
      //         440 = 20 rows x 22. (This comment previously said "880 = 10 rows x 4 x 22",
      //         which contradicted geometry.rows outright; both shipped for three releases.)
      //         ADOPTED
      racksPerRppGroup: 22,
      // source: 5,000 A LV busway trunk class (Canalis KTA / Starline T5 range). ADOPTED
      buswayTrunkA: 5000,
      // source: PLN Java-Bali grid emission factor 0.69 kgCO2/kWh (2025), the figure the page
      //         already used in nine separate literals. Named once here. ADOPTED
      gridKgCo2PerKwh: 0.69,
      // source: auxiliary + balance-of-plant as a fraction of IT (lighting, controls,
      //         security, offices). ASSUMED
      auxFractionOfIt: 0.0035,

      /* ----------------------------------------------------------------------
       * THE MEDIUM- AND HIGH-VOLTAGE CHAIN (v3.2.0)
       * ----------------------------------------------------------------------
       * Owner, from the live SLD: the source box read "PLN 20kV" with the subtitle
       * "150kV Substation" — two voltages at once — and the chain then went straight
       * from it to a 2.5 MVA transformer and 400 V. "Harusnya memang 150kv", and
       * "aneh masak 150kv di step-down ke 400v pakai trafo". Both halves were right.
       *
       * Until this release `voltageLL: 400` was the ONLY voltage in the whole engine —
       * dcai-engine.js even labelled its own block "LV distribution" — so every kV
       * string on the page was page-authored prose inside a declared-basis escape
       * hatch, and no gate could contradict it. That is why the contradiction survived.
       *
       * Why the drawing could not be right at 20 kV, in one line: the facility draws
       *   654 MVA / (sqrt3 x 20 kV) = 18,887 A,
       * and the Schneider SM6 ring main the drawing showed carrying it is rated 630 A.
       * Thirty times over. And a 2.5 MVA cast-resin unit substation is a 20 kV machine:
       * at 150 kV the impulse withstand is 650-750 kV BIL, so the device the drawing
       * implied cannot be built.
       * -------------------------------------------------------------------- */

      // source: PLN Java-Bali subtransmission voltage, and the owner's decision
      //         2026-09-09 ("harusnya memang 150kv"). ADOPTED
      hvIntakeKv: 150,
      // source: PLN standard distribution voltage in Indonesia; the campus MV level. ADOPTED
      mvKv: 20,
      // source: thermal rating of one 150 kV double-circuit line on ACSR "Zebra" class
      //         conductor, the usual Java 150 kV build. ADOPTED — this states what the
      //         intake REQUIRES, not that PLN has granted it.
      hvCircuitMva: 250,
      // source: 150/20 kV ONAF power transformer, one per hall per feed. 100 MVA is the
      //         size that aligns one machine to one hall feed (16 machines, 16 HV bays)
      //         instead of 32 at 60 MVA, while its 2,887 A secondary still lands on a
      //         catalogue 3,150 A board. ADOPTED
      mainTxMva: 100,
      // source: typical short-circuit impedance for a 100 MVA 150/20 kV unit. It is what
      //         decides the fault level the 20 kV switchgear must clear. ADOPTED
      mainTxImpedancePct: 14,
      // source: 20 kV metal-clad indoor switchgear, standard busbar and short-time ratings.
      //         The bus tie runs NORMALLY OPEN so two mains never parallel onto one
      //         section: paralleled, the fault level doubles past the gear. ADOPTED
      mvBoardRatedA: 3150,
      mvBoardKaRating: 31.5,
      // source: 20 kV feeder circuit-breaker class serving a group of unit substations. ADOPTED
      mvFeederRatedA: 630
    },

    /* ------------------------------------------------------------------------
     * HALL GEOMETRY
     * ----------------------------------------------------------------------*/
    geometry: {
      // source: the room is unchanged from the four-hall basis. What changed is that its floor
      //         is now BUDGETED rather than asserted: see geometry.floor_* in the engine, which
      //         adds the rack field, the aisles, the CDU gallery and the air plant and requires
      //         the total to fit. ADOPTED
      lengthM: 62,
      // source: Amendment 9 (v3.114.0) — the width stack: 2 x 3 m fan-wall galleries + 13.2 m row
      //         + 0 m corridor + 4.02 m CDU line = 23.22 m, no empty band (was 31 m with 3.3 m empty);
      //         the length closes the same way. Amendment 11 (v3.118.0): 23.1 -> 23.22, the row-end
      //         aisle is 1.12 m (see rowEndAisleM). ADOPTED
      widthM: 23.22,
      // source: the room is unchanged from the four-hall basis (clear height). ADOPTED
      heightM: 5.5,
      // source: 440 racks / 22 per row. A row is one RPP group, so the electrical unit of
      //         account and the floor unit of account are the same object. ADOPTED
      rows: 20,
      // source: v3.21.7 — ONE bank of 20 rows across the 62 m length, each 13.2 m row running
      //         north-south between the two fan-wall galleries, the hyperscale liquid hall pattern
      //         (Vertiv 360AI RD0019: perimeter CHW fan walls + liquid-to-liquid CDUs; Schneider
      //         GB300 NVL72 hall). The retired basis was two banks around a central cross aisle,
      //         which pushed the whole air plant into the east half of the room and made the cold
      //         air travel 31 m. rows per bank = rows / banks must be an integer. ADOPTED
      banks: 1,
      // source: NVIDIA GB300 NVL72 design guide rack footprint class 600 x 1200 mm. ADOPTED
      rackFootprintM2: 0.72,
      // source: the same 600 x 1200 mm class, stated as the two dimensions the floor plan needs
      //         rather than only their product. ADOPTED
      rackPitchM: 0.6,
      rackDepthM: 1.2,
      // source: two 600 mm floor tiles of cold aisle (the ASHRAE-conventional minimum for a
      //         serviceable front), and a contained hot aisle at 0.7 m — enough for a door swing
      //         and a technician, not for two. Row pitch is DERIVED from these, and lands on the
      //         3.1 m that the retired four-hall comment asserted as prose: 1.2 + 1.2 + 0.7.
      //         Aisles are NOT shared between back-to-back rows here, because overhead TCS
      //         manifolds and containment doors need the full clearance on both faces. ADOPTED
      coldAisleM: 1.2,
      hotAisleM: 0.7,
      // source: Amendment 9 (owner 2026-11-26 "Gak perlu ada service corridor"): NO service corridor.
      //         The row ends face the CDU line's own north access face (rowEndAisleM, inside
      //         cduLineDepthM); that aisle is the walkway along the row ends, and the TCS headers and
      //         busway feeders run overhead above it. Was 4.6 m (v3.21.7). ADOPTED
      crossAisleM: 0,
      // source: rowEndAisleM checked v3.135.1 (UIUX ledger DCAI-L25), primary text read:
      //         NFPA 101 (2012) 7.3.4.1(2): any means of egress not less than 36 in (915 mm) where its
      //         chapter sets no other width. Indonesia, Permen PU 26/PRT/M/2008 Lamp. 3.10.3.3.1(2):
      //         not less than 915 mm; capacity 5 mm per person on level ground (Tabel 3.10.3.1,
      //         "Lain-lainnya") = 260 mm for 52. Permen PUPR 14/PRT/M/2017 Lamp. II A.3.a: a corridor
      //         takes one wheelchair user at 92 cm (1.12 m clears it); its 152 cm (one wheelchair user
      //         and one walker passing) is for a corridor between two walls, and evacuation widths
      //         follow the fire regulation (A.3.a.16), so it is not applied to this walkway.
      //         Not checked: the NFPA 101 occupancy chapter a real site is classed under (business or
      //         industrial) and the local authority's own reading.
      // source: Amendment 11 (owner 2026-12-05 "kmu yg putuskan"): the walkway along the row ends.
      //         IBC 2021 ch. 10: an aisle is not narrower than the corridor width (§1018.5); the
      //         corridor table gives 44 in (1,118 mm) for an occupant load of 50 or more. This hall
      //         is 15,400 ft2 at 300 ft2 gross per occupant (Table 1004.5, mechanical equipment) =
      //         52 occupants. 1.12 m clears 1,118 mm. Was 1 m, ASSUMED (Amendment 9). ADOPTED
      rowEndAisleM: 1.12,
      // source: the CDU line south of the service corridor: CoolIT CHx1000 class 1.9 m deep with
      //         the 1.12 m row-end aisle on its north face and 1 m of access on its south face
      //         = 4.02 m (was 3.9 m with 1 m on each face, before Amendment 11). ADOPTED
      cduLineDepthM: 4.02,
      // source: CoolIT CHx1000 class, about 0.9 x 1.9 m on plan, plus 1 m of access at each end
      //         = 0.9 x 3.9 (0.9 x 4.02 = 3.6 since Amendment 11). Rounded to 4 m2 of serviced floor per unit. ADOPTED
      cduServiceM2: 4,
      // source: v3.21.7 — the air plant is CHW FAN WALLS in two galleries, one along each long
      //         wall (north and south), discharging into the cold aisles and drawing the contained
      //         hot aisles back through the ceiling plenum (Vertiv 360AI RD0019 "Chilled Water
      //         Modular Fan Wall", perimeter air). Each installed air unit is one fan-wall module
      //         of the gallery. ADOPTED
      fanWallGalleries: 2,
      // source: coil face velocity for a CHW air handler. Above roughly 3 m/s the coil carries
      //         moisture off the fins and the static penalty climbs steeply; 2.5 m/s is the
      //         conventional design point. It is the number that decides whether the air a hall
      //         must move can physically pass through the wall it has. ADOPTED
      fanWallFaceVelocityMs: 2.5,
      // source: standard air at the supply plane, for the volumetric flow the fan wall must pass.
      //         STANDARD
      airDensityKgM3: 1.2,
      airCpKjKgK: 1.005,
      // source: a CRAH/AHU gallery is about 1 m of unit plus 1 m of front access and 1 m of rear
      //         pipe and coil-pull space. 3 m is the depth that lets a unit be serviced and pulled
      //         without shutting the row next to it. The number matters because it converts the
      //         gallery's FLOOR area into its FRONTAGE, and frontage is what a hall perimeter can
      //         or cannot supply — the check that the retired four-hall basis failed. ADOPTED
      airPlantDepthM: 3
    },

    /* ------------------------------------------------------------------------
     * SITE — the campus that carries the plant the engine sizes (v3.21.9)
     *
     * A 628 MW plant does not fit inside the building that holds its halls: 631 dry coolers
     * want ~4.6x the roof and 171 gensets ~2.2x the ground floor. These leaves are the per-unit
     * FLOOR ALLOWANCES that turn the engine's counts into yard and room areas. Each is an
     * allowance per installed unit INCLUDING its service and access clearance, not a vendor
     * footprint; every one is ASSUMED and the site plan says so.
     * ----------------------------------------------------------------------*/
    site: {
      // source: building core west of the halls — two egress stairs, goods + passenger lift,
      //         MEP risers and the MDF stacked through every level. ASSUMED
      coreDepthM: 8,
      // source: spine corridor between the north and south hall of a level: egress, equipment
      //         moves and the cable/pipe tray route between core and electrical wing. ASSUMED
      spineM: 6,
      // source: one 1.25 MW UPS frame with front access and rear clearance. ASSUMED allowance
      upsFrameM2: 6,
      // source: one 2.5 MVA cast-resin unit substation (transformer + LV main board section)
      //         with its working clearances. ASSUMED allowance
      unitSubM2: 20,
      // source: lithium-ion battery cabinets with their access aisle, expressed as stored energy
      //         per square metre of battery room. ASSUMED allowance
      batteryKwhPerM2: 50,
      // source: corridors, cable ways and maintenance space inside the electrical rooms, as a
      //         multiplier on the equipment allowance. ASSUMED
      electricalCirculation: 1.25,
      // source: one 1 MW V-bank dry cooler with its row spacing and maintenance aisle, the
      //         spacing that keeps discharge air from recirculating into the next unit. ASSUMED
      dryCoolerM2: 45,
      // source: share of the roof that can carry plant after setbacks, access ways, risers and
      //         the lightning-protection grid. ASSUMED
      roofUsableFraction: 0.7,
      // source: one 4 MW containerised genset with its radiator, exhaust and access aisle. ASSUMED
      gensetM2: 80,
      // source: one 4 MW water-cooled chiller with tube-pull clearance. ASSUMED allowance
      chillerM2: 45,
      // source: pumps, headers and the plant room aisles as a multiplier on the chiller
      //         allowance. ASSUMED
      chillerPlantFactor: 1.4,
      // source: one 100 MVA ONAF main transformer outdoors, with its fire walls and oil bund.
      //         ASSUMED allowance
      mainTxM2: 300,
      // source: one 150 kV GIS bay, its share of the GIS hall and its control room. ASSUMED
      gisBayM2: 30,
      // source: on-site fuel for the gensets at the worst-bin facility load. Uptime Institute
      //         Tier topology asks for at least 12 h on site; 24 h is the design basis adopted
      //         here. ADOPTED
      fuelAutonomyH: 24,
      // source: specific diesel consumption of a large MV genset near full load. ASSUMED
      dieselLPerKwh: 0.25,
      // source: above-ground bunded tank farm, plan area per cubic metre stored, including
      //         tank spacing and the bund. ASSUMED allowance
      fuelFarmM2PerM3: 0.4,
      // source: campus roads, two lanes with verges, wide enough for a fuel tanker and a
      //         transformer transporter to pass; the same width rings the yards inside the
      //         fence and separates the bands. ASSUMED
      roadM: 12,
      // source: landscape setback between the property line and the security fence. ASSUMED
      setbackM: 6,
      // source: package sewage treatment plant for the campus staff, with its tanks. ASSUMED allowance
      stpM2: 240
    },

    /* ------------------------------------------------------------------------
     * WEATHER — annual dry-bulb bins for the annual PUE
     * ----------------------------------------------------------------------*/
    weather: {
      // source: SHAPED for a tropical lowland site around the 34 C design point. NOT a
      //         TMY. Hours sum to 8,760. ASSUMED — until a TMY file exists, every annual
      //         figure downstream is ASSUMED and says so.
      basis: 'ASSUMED — shaped bins, not a TMY file',
      bins: [
        { ambientDbC: 24, hours: 600 },
        { ambientDbC: 26, hours: 1400 },
        { ambientDbC: 28, hours: 2200 },
        { ambientDbC: 30, hours: 2300 },
        { ambientDbC: 32, hours: 1500 },
        { ambientDbC: 34, hours: 600 },
        { ambientDbC: 36, hours: 160 }
      ]
    },

    /* PUE design band — a TARGET, never a denominator or a fudge (Rule 4). */
    // source: BASELINE-DECISION.md "PUE (design) | 1.12 - 1.25", carried. LABEL/TARGET
    pueDesignBand: { min: 1.12, max: 1.25, target: 1.12 }
  };

  deepFreeze(MODEL);

  if (root) { root.DCAI_MODEL = MODEL; }
  if (typeof module !== 'undefined' && module.exports) { module.exports = MODEL; }

})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
