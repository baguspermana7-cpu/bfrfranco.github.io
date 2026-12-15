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
4. Out of scope (recorded): the modal's demo-account box still shows on pages a demo account cannot open; the stale
   comment above the `datahall-ai` row ("pro users pass").

## Laws (`tools/test-gate-copy.mjs`)
- GC1 every page-access row: `gateMessage(key, true|false)` is the copy of its class.
- GC2 `requiredFor(key)` equals the shipped matrix for every row (read in node).
- GC3 a proven plain pro on Second Brain and an incident dossier sees the root line; on DC AI the educator-or-root line.
- GC4 signed out on Second Brain: the root sign-in line or no prompt, never the Pro line.
- GC5 `dc-conventional.html` no longer types the Pro line.

Red on v3.133.1: GC1, GC2, GC3 x3, GC4, GC5 (8 of 10). Green: 93 checks over 42 rows.
