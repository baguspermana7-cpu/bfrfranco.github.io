# PRD-AUTH-GATE-COPY — the sign-in prompt names the account the page really needs

Status: shipped v3.133.2 (2026-12-15). Source: peer session report (Second Brain release), verified on v3.133.1.

## Problem (measured on v3.133.1, 5d1a73cd8)
`auth.js` `enforceTierFeatureAccess()` shows one fixed line on every locked page: "Pro or Educator access required for
this module." (signed out: "Please sign in with a Pro or Educator account …"). The flags matrix
(`js/rz-feature-flags.js`) disagrees on two classes of page:

| class | page keys (42 page-access rows in all) | who passes | what the prompt said |
|---|---|---|---|
| root only | second-brain, vector-index, dc-incidents, dcmoc, … | root | Pro or Educator |
| root + educator | datahall-ai, dc-conventional (`EDUCATOR_ACCESS_PAGES`) | root, educator; plain pro is locked out | Pro or Educator |

A signed-in plain pro account (proven through the Supabase stub) saw "Pro or Educator access required" on Second
Brain, on an incident dossier and on DC AI, then got nowhere when signing in again. `dc-conventional.html` types its own
Sign-in button prompt with the same wrong line. The copy promised access a Pro account cannot get.

## Decisions
1. The matrix owns the answer: `_rzFeatures.requiredFor(pageKey, featureKey)` returns the lowest account that passes
   in the SHIPPED matrix: `free` | `demo` | `pro` | `educator` (the root + educator pages) | `root`. It is for copy
   only; access stays with `has()` (server overrides included).
2. `auth.js` `_rzAuth.gateMessage(pageKey, signedIn)` turns it into the line: root → "Root access required for this
   module." / "Please sign in with a root account to access this module."; educator → "Educator or root access
   required …" / "Please sign in with an Educator or root account …"; anything a pro account passes → the old line,
   unchanged. `enforceTierFeatureAccess()` uses it.
3. `dc-conventional.html` Sign-in button: "Educator or root access required for DC Conventional."
4. Amendment 1 (v3.133.3): a gate prompt for a page a demo account cannot open hides the modal's demo-account box
   (`_rzAuth._gateNeed`, set by the gate or by `showRootGatePrompt(message, pageKey)`, cleared on close); the ordinary
   Sign In still shows it. The stale comment above the `datahall-ai` row ("pro users pass") is corrected.

## Laws (`tools/test-gate-copy.mjs`)
- GC1 every page-access row: `gateMessage(key, true|false)` is the copy of its class.
- GC2 `requiredFor(key)` equals the shipped matrix for every row (read in node).
- GC3 a proven plain pro on Second Brain and an incident dossier sees the root line; on DC AI the educator-or-root line.
- GC4 signed out on Second Brain: the root sign-in line or no prompt, never the Pro line.
- GC5 `dc-conventional.html` no longer types the Pro line.
- GC6 the gate prompt on Second Brain (pro and signed out), an incident dossier and DC AI hides the demo-account box;
  GC7 after it closes the ordinary Sign In shows it; GC8 an ungated page's Sign In shows it. GC6 red on v3.133.2 (4).

Red on v3.133.1: GC1, GC2, GC3 x3, GC4, GC5 (8 of 10). Green: 93 checks over 42 rows.
