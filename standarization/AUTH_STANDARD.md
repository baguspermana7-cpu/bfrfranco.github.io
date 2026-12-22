# Authentication System Standard — ResistanceZero

> **Version**: 1.0 | **Updated**: 2026-02-16
>
> **See also**: [`CALC_ENGINE_PLAN.md`](./CALC_ENGINE_PLAN.md) &mdash; Phase 1 of the
> calculator engine consolidation roadmap extracts the inline auth pattern
> documented below into a shared `calc-auth.js` library. **Do not add new
> inline `VALID_USERS` arrays or session-check code to new calculators** &mdash;
> consult the consolidation plan first so the new calculator can adopt the
> shared engine when Phase 1 ships.

---

## Architecture

```
┌─────────────┐     ┌──────────────────┐     ┌──────────────────┐
│  auth.js    │────>│  localStorage    │<────│ Article Login    │
│ (shared)    │     │ rz_premium_      │     │ Modal (per-page) │
│             │     │ session          │     │                  │
│ - Navbar UI │     │ {email, tier,    │     │ - showLoginModal │
│ - Global    │     │  expires}        │     │ - handleLogin    │
│   modal     │     └──────────────────┘     │ - dispatch event │
└─────────────┘              │               └──────────────────┘
       ▲                     │                        │
       │         ┌───────────┴───────────┐           │
       └─────────│  'rz-auth-change'     │───────────┘
                 │   CustomEvent          │
                 └───────────────────────┘
```

---

## Session Format

**Key**: `rz_premium_session`

```json
{
  "email": "demo@resistancezero.com",
  "tier": "pro",
  "expires": "2026-03-18T00:00:00.000Z"
}
```

- **Tier values**: `"pro"` (only tier currently)
- **Expiry**: 30 days from login
- **Null/missing/expired** = not authenticated

---

## Valid Credentials

| Email | Password | Tier | Role | Source |
|-------|----------|------|------|--------|
| `bagus@resistancezero.com` | `[redacted — rotated]` | pro | root | Hardcoded in auth.js + all pages |
| `admin@resistancezero.com` | `[redacted — rotated]` | pro | root | Hardcoded in auth.js + all pages |
| `educator@resistancezero.com` | `[redacted]` | pro | educator | Supabase account; educator role from the server (`educator_allowlist` row or `profiles.role`) — add it in rz-ops → Users → Educators |
| `demo@resistancezero.com` | `demo2026` | demo | demo | Hardcoded in auth.js + all pages |
| *(manual accounts)* | *(varies)* | *(varies)* | pro | `rz_manual_accounts` localStorage |

**Root** = full pro access + rz-ops admin console. **Pro** = calculator pro features only (no rz-ops access).

**Demo account** is the primary test/showcase credential.

---

## auth.js — Shared Module

### What It Does
1. Injects Login/Logout buttons into navbar (auto-detects 4 navbar types)
2. Injects global login modal with demo credentials hint
3. Manages session state (login, logout, expiry check)
4. Listens for `rz-auth-change` event to update navbar
5. Dispatches `rz-auth-change` after its own login/logout

### Navbar Detection Types
| Type | Selector | Articles |
|------|----------|----------|
| A | `ul.nav-menu` + `.theme-toggle` | 1-10, most pages |
| B | `.nav-links` + `.nav-back` | calculators, DC solutions |
| C | `.hdr-r` or `.header-right` | datahallAI, dc-conventional |
| D | Fallback: `nav` or `header` | Any remaining pages |

### Loading
```html
<!-- Always at bottom of page, before </body> -->
<script src="auth.js"></script>
```

---

## Article-Specific Login Modal

Each article with Pro Mode has its OWN login modal (separate from auth.js global modal). This is because:
- Article modals are themed to match the article
- They describe what Pro unlocks for THAT specific calculator
- They trigger article-specific unlock logic after login

### Required Elements
```html
<div class="[prefix]login-overlay" id="[prefix]LoginOverlay">
  <div class="[prefix]login-box">
    <button class="[prefix]login-close" onclick="[prefix]HideLogin()">&times;</button>
    <h3><i class="fas fa-lock" style="color:THEME;"></i> Pro Analysis</h3>
    <p>Unlock [specific features] for this calculator.</p>
    <input type="email" id="[prefix]LoginEmail" placeholder="Email address">
    <input type="password" id="[prefix]LoginPass" placeholder="Password">
    <button class="[prefix]login-submit" onclick="[prefix]HandleLogin()">
      Unlock Pro Analysis
    </button>
    <div class="[prefix]login-error" id="[prefix]LoginError">
      Invalid credentials.
    </div>
    <div class="[prefix]login-demo">
      Demo: <code>demo@resistancezero.com</code> / <code>demo2026</code>
    </div>
    <div style="text-align:center;margin-top:10px;font-size:0.68rem;color:#475569;line-height:1.5;">
      By signing in, you agree to our <a href="terms.html" style="color:THEME;text-decoration:none;">Terms</a> &amp; <a href="privacy.html" style="color:THEME;text-decoration:none;">Privacy Policy</a>
    </div>
  </div>
</div>
```

> **IMPORTANT**: The Terms & Privacy Policy line is **mandatory** on ALL login modals — both the shared auth.js modal and every page-specific inline modal. Use the page's accent color for link styling (e.g., `#0e7490` instrument cyan, `#dc2626` red, `#991b1b` dark red — v3.6.1 replaced the `#8b5cf6` example: the whole violet family is banned and `tools/test-purple-family.mjs` enforces it by hue, so an example in that band would be an instruction to fail the gate). This was a recurring issue found in FF-1, geopolitics-2/3, cx-calculator, rfs-readiness-workbench, and articles 19-21 (March 2026).

### Login Handler Pattern

> **CRITICAL — NEVER hardcode custom credentials.** Always validate against the SAME credential list from the Valid Credentials table above. This is a recurring bug — article-22, and earlier pages shipped with made-up credentials like `admin/admin123` or `demo/demo123` that don't match auth.js. The calculator login rejected valid root/pro users.

```js
function handleLogin() {
  var email = document.getElementById('[prefix]LoginEmail').value.trim();
  var pass = document.getElementById('[prefix]LoginPass').value;

  /* ── MUST match Valid Credentials table exactly ── */
  var VALID = [
    { email: 'demo@resistancezero.com',  password: 'demo2026' },
    { email: 'bagus@resistancezero.com',  password: '[redacted — rotated]' },
    { email: 'admin@resistancezero.com',  password: '[redacted — rotated]' }
  ];
  var found = VALID.some(function(u) {
    return u.email.toLowerCase() === email.toLowerCase() && u.password === pass;
  });

  if (found) {
    // Store session
    localStorage.setItem('rz_premium_session', JSON.stringify({
      email: email,
      tier: 'pro',
      expires: new Date(Date.now() + 30 * 86400000).toISOString()
    }));

    // Update local state
    isPremium = true;
    hideLogin();
    unlockPanels();
    setMode('pro');

    // CRITICAL: Notify auth.js to update navbar
    window.dispatchEvent(new CustomEvent('rz-auth-change', {
      detail: { email: email, tier: 'pro', action: 'login' }
    }));
  } else {
    document.getElementById('[prefix]LoginError').style.display = 'block';
  }
}
```

---

## Event System

### `rz-auth-change` CustomEvent

**Dispatched by**:
- auth.js `doLogin()` — after global modal login
- auth.js `logout()` — after logout
- Each article's `handleLogin()` — after article modal login

**Listened by**:
- auth.js — `updateAuthUI()` (hides/shows navbar buttons)
- Each article — unlock panels, switch to Pro mode

### Detail Payload
```js
{
  email: 'demo@resistancezero.com',
  tier: 'pro',
  action: 'login'  // or 'logout'
}
```

---

## Session Check on Page Load

```js
// At start of article's Pro JS
var session = null;
try {
  session = JSON.parse(localStorage.getItem('rz_premium_session'));
  if (session && new Date(session.expires) < new Date()) {
    localStorage.removeItem('rz_premium_session');
    session = null;
  }
} catch(e) { session = null; }
var isPremium = !!session;

// If premium on load, unlock panels AND switch to Pro mode
if (isPremium) {
  activatePremiumUI();  // must call setMode('pro')
}
```

### `activatePremiumUI()` Pattern (standalone calculators)

Every standalone calculator's `activatePremiumUI()` function MUST call `setMode('pro')`. This ensures Pro panels auto-populate with data when a stored session is detected on page load. Without it, `currentMode` stays `'free'` and `calculate()` skips Pro panel updates.

```js
function activatePremiumUI() {
    var proBtn = document.getElementById('btnProMode');
    if (proBtn) proBtn.classList.remove('locked-hint');
    var pdfBtn = document.getElementById('btnExportPDF');
    if (pdfBtn) pdfBtn.classList.remove('disabled');
    updateNavbarAuthUI();
    setMode('pro');  // REQUIRED — triggers calculate() which populates Pro panels
}
```

---

## Admin Dashboard

- File: `admin.html`
- Manual account creation stored in `rz_manual_accounts` localStorage
- KPIs, user table, credential vault
- Admin credentials: same as `admin@resistancezero.com`

---

## New Article/Page Checklist

Before publishing any new article or calculator page, verify ALL of the following:

- [ ] `<script src="auth.js?v=20260228"></script>` loaded before `</body>`
- [ ] If page has inline login modal: **Terms & Privacy line present** after demo credentials
- [ ] `terms.html` and `privacy.html` links use page accent color
- [ ] Calculator disclaimer section present (if page has interactive calculator)
- [ ] Cookie banner HTML present (matches other articles)
- [ ] **Inline login credentials match Valid Credentials table exactly** (never hardcode custom credentials)
- [ ] `rz-auth-change` event dispatched after inline login
- [ ] `rz-auth-change` event listener present (sync with cross-page auth)
- [ ] Session check on page load (auto-unlock Pro if session exists)
- [ ] Page added to `sitemap.xml` and `search-index.json`
- [ ] BreadcrumbList schema added
- [ ] hreflang en + x-default tags in `<head>`

> **Lesson learned (March 2026):** FF-1, geopolitics-2/3, cx-calculator, rfs-readiness-workbench, and articles 19-21 were all shipped without the standard Terms & Privacy text in their login modals, and some were missing auth.js entirely. This checklist prevents that.

---

## Bug History

| Date | Bug | Fix |
|------|-----|-----|
| 2026-02-16 | Login button visible when already logged in | Added `rz-auth-change` listener to auth.js `updateAuthUI()` |
| 2026-02-16 | No demo hint in auth.js global modal | Added demo credentials div after Sign In button |
| 2026-02-27 | ROI calculator Pro panels show "--" on page load with stored session | `activatePremiumUI()` was missing `setMode('pro')` call — added it |
| 2026-02-27 | tia-942 & tier-advisor: auth/tooltips/DOMContentLoaded broken | `</script>` in PDF export string closed main script block — moved cookie HTML to separate block |
| 2026-03-20 | FF-1, geo-3, cx-calc, rfs-workbench missing Terms/Privacy in inline login modals | Added terms/privacy text to all inline login modals |
| 2026-03-20 | article-19, article-20, article-21, cx-calc, rfs-workbench missing auth.js | Added `<script src="auth.js?v=20260228"></script>` before `</body>` |
| 2026-03-20 | CAPEX & OPEX: Pro button shows "Logout from your account?" confirm dialog when already logged in | `activatePremiumUI()` was rebinding button onclick to `logoutPremium()`. Removed rebinding — Pro button always calls mode-switch handler. Added `rz-auth-change` listener/dispatch. |
| 2026-03-20 | article-22 calculator hardcoded `admin/admin123` and `demo/demo123` — rejected valid root/pro users | Aligned credentials with auth.js Valid Credentials table. Added `checkAuthState()` for localStorage session detection on load. Added `rz-auth-change` listener. |

---

## Anti-Pattern: Never Rebind Pro Button to Logout

**NEVER** change a Pro/Premium button's `onclick` handler to call a logout function.

### Wrong (causes confirm dialog on Pro click):
```js
// In activatePremiumUI():
premBtn.onclick = function() { logoutPremium(); };  // BUG!
```

### Correct:
```js
// Pro button ALWAYS keeps its original onclick (handlePremiumTab / setMode)
// activatePremiumUI() only changes text/style/badge — never rebinds onclick
function activatePremiumUI() {
    premBtn.classList.add('premium-active');
    premBtn.innerHTML = '<i class="fas fa-crown"></i> Premium Active';
    // DO NOT change premBtn.onclick
    switchMode('advanced');
    updateNavbarAuthUI();
}
```

### Rules:
1. Pro button ALWAYS calls its mode-switch handler (`handlePremiumTab()`, `setMode('pro')`)
2. Logout is ONLY triggered from the dedicated navbar dropdown "Logout" button
3. `activatePremiumUI()` changes button appearance only — never rebinds onclick
4. Every calculator page MUST dispatch `rz-auth-change` on login AND logout
5. Every calculator page MUST listen for `rz-auth-change` to sync with cross-page auth

---

## Auth tiers (4-tier matrix, educator-tier expansion 2026-05-22)

> Added by Tasks 1–7 of the educator-tier migration. Supersedes the
> single-tier `"pro"`-only model documented above. The session schema is
> unchanged — only the resolver semantics and the feature-flag matrix
> expanded. Existing inline `session.tier === 'pro'` checks across the
> codebase remain correct because educator users ALSO have `tier === 'pro'`
> (educator is a ROLE, not a separate tier).

### Tier ladder (4 levels — feature-flag matrix columns)

```
free  →  demo  →  pro  →  root
```

- **`free`** — unauthenticated visitor. Site pages reachable, calc free-tier
  features only.
- **`demo`** — `demo@resistancezero.com` and similar showcase accounts.
  Unlocks demo-gated features per matrix; cannot reach DC suites.
- **`pro`** — paid Pro accounts and educator accounts (educator users
  consume the PRO column). Full calculator pro features, DC AI, DC
  Conventional, DCMOC, LTC labs.
- **`root`** — admin accounts (`bagus@`, `admin@`). PRO column access plus
  rz-ops admin panel and root-only modules (currently
  `/dc-market-tracker.html`).

### Role ladder (5 roles — orthogonal to tier)

```
free  →  demo  →  pro  →  educator  →  root
```

- Role is attached to the session record (`session.role`) or detected from
  email via `detectRole(email)` in `auth.js`.
- **`educator`** sits between `pro` and `root` for badging/policy purposes
  but resolves to the PRO column for feature-flag access (educator gets
  pro-tier feature access **and** rz-ops admin-panel access is blocked
  the same as for pro).
- Root remains the only role that passes rz-ops gates and the root-only
  page list.

### Helper API additions

```js
window._rzAuth.getTier(session?)         // 'free' | 'demo' | 'pro'
window._rzAuth.getRoleFromSession(session) // '' | 'demo' | 'pro' | 'educator' | 'root'
window._rzAuth.enforceTierFeatureAccess(pageKey)
  // Page-level gate driven by rz-feature-flags.js.
  // Resolves session → tier → consults `page-access` feature on pageKey.
  // Root short-circuits to true. On denial, locks the page body + shows
  // the existing "Restricted Access" UX. Used by datahallAI.html,
  // dc-conventional.html, dcmoc/index.html, and the LTC labs.
```

### `page-access` feature convention

Each `rz-feature-flags.js` page entry MAY define a feature named
`page-access` (booleans for each of the four tiers). `enforceTierFeatureAccess(pageKey)`
consults this single key to decide whether the body renders or the
restricted-access overlay shows. This pattern replaced the legacy
`ROOT_ONLY_PATHS` hard block for DC AI, DC Conventional, DCMOC, and all
LTC labs.

**What `ROOT_ONLY_PATHS` still does (link locks).** `auth.js` keeps a short list for links only: every `<a href>`
that `isRootOnlyHref()` matches gets the lock icon, the title "Root account required" and a capture-phase click
guard that opens the sign-in modal instead of navigating. An entry matches the exact path, the path plus `/`, or a
folder below it. An entry that ends in `-` (`/incident-`) is a file-name prefix and matches every
`/incident-*.html` file at that level (PRD-Q01 FR-13, D-Q01-3, v3.143.0). After any change: rebuild `auth.min.js`
(`node tools/audit-min-twins.mjs --fix`) and run `node tools/test-relations.mjs --law L6`.

```js
// rz-feature-flags.js excerpt — DC pages converted to matrix gates (pro: false — root + educator only,
// educators admitted by EDUCATOR_ACCESS_PAGES in has(); corrected v3.133.2):
'datahall-ai': {
  'page-access':         { free: false, demo: false, pro: false, root: true },
  /* …other features… */
},
```

**The prompt names the account the page needs (v3.133.2).** `enforceTierFeatureAccess()` takes its line from
`_rzAuth.gateMessage(pageKey, signedIn)`, which reads `_rzFeatures.requiredFor(pageKey)` from the shipped matrix:
root-only rows say "Root access required", the root + educator pages (`EDUCATOR_ACCESS_PAGES`: datahall-ai,
dc-conventional) "Educator or root access required", every row a pro account passes keeps "Pro or Educator". Never type
an access line in a page; call `gateMessage`. Gate: `tools/test-gate-copy.mjs`.

**No demo account where a demo account cannot pass (v3.133.3).** A gate prompt hides the modal's demo-account
box when the page needs more than a demo account (`_rzAuth._gateNeed`, set by `enforceTierFeatureAccess()` or
`showRootGatePrompt(message, pageKey)`, cleared by `hideModal()`). A page that opens the prompt itself passes its key.
Gate: `tools/test-gate-copy.mjs` GC6-GC8.

**Fail closed until `_rzAuth` decides (v3.63.2).** A page's inline gate starts with `body.locked` and calls
`_rzAuth.enforceTierFeatureAccess(pageKey)` once auth.js has loaded. Until then — or when auth.js never loads — it keeps
the lock. It never reads `rz_premium_session` (or any other client-written record) to unlock: anyone can write that key
from the console. datahallAI.html: gate `tools/test-dh-operator.mjs` A1 (auth.js blocked + a forged root session stays
locked; failed on v3.63.1) and A2 (a signed-in Pro session still opens). dc-conventional.html still carries the old
`readSessionDirect()` fallback (owner of that page to align).

Scope of this rule: it covers the inline gate only. `_rzAuth` itself still takes the role from the stored session record
(`auth.js` `getSession`, `enforceTierFeatureAccess`), which is also client-written — a hand-written `role: "root"` passes
once auth.js has loaded. Closed for `root` and `educator` in v3.64.0 (next paragraph); the Pro tier still comes from the record.

**Privileged roles need a proof (v3.64.0, audit 2026-11-16 S1).** `rz_premium_session` is a client-written mirror:
it names who the UI shows, it proves nothing. In `auth.js`:
- `getRoleFromSession()` returns `root` or `educator` only when `proven` (the account the Supabase SERVER confirmed on
  this page load through `serverUser()` → `auth.getUser()`, role from `resolveServerRole` / `is_educator()`) has the
  same email as the record. Never `auth.getSession()`: it reads `sb-*-auth-token` from localStorage without checking
  the signature, so a typed token names any account. When the server cannot be asked (offline) the record is kept
  and its privileged role stays unproven; only an answer "nobody / someone else" removes a root-email record. Otherwise the
  record is worth `pro` at most. A root email in the record is a root claim whatever its `role` field says.
- `proveIdentity()` runs at init when the record claims a privileged role; a Supabase sign-in, `rehydrateFromSupabase`
  and `syncServerRole` set the proof too. No proof: a root-email record is removed, any other loses the role.
- The Worker path (`rz_auth_v2`, `rz_auth_gw`) is not a proof: both keys are client-written.
- `enforceTierFeatureAccess()` keeps the page locked without a prompt while the proof is pending and runs again when it
  lands (`afterProof`). `isRootAccess()` follows the proven role.
- Never add a synchronous "fast path" that unlocks from the record (root email list, `role` field) in a page.
  Known holdouts: `dc-conventional.html` (`readSessionDirect`), `ltc-system-modelling-lab.html` (`rootFastPath`).
- Gate: `tools/test-dh-operator.mjs` Z1–Z4 (Z1, Z3 fail on v3.63.3; Z4 on a `getSession()`-based proof). Rebuild `auth.min.js` with
  `terser auth.js -o auth.min.js --compress --mangle` and fix the tokens of both files.
Limit: the Pro tier is still taken from the record (paywall grade); static HTML is downloadable whatever the gate does.

### Educator allowlist storage (server, v3.57.x — audit F2)

Educator status comes **only from the server**: `public.is_educator()` is true
when the caller's `profiles.role = 'educator'` or their email is in
`public.educator_allowlist` (root-only read/write under RLS).

- **Login / rehydrate** (`auth.js`): after Supabase sign-in,
  `resolveServerRole()` sets the session role — root/demo from the email,
  otherwise `'educator'` when `rzSupa.isEducator()` returns true, else `'pro'`.
- **Existing sessions**: `syncServerRole()` re-checks after first paint (at most
  every 10 min per tab, `sessionStorage.rz_role_checked_v1`) and corrects the
  session both ways. A session that says `educator` with no Supabase login is
  downgraded to `pro` (that role could only have come from the retired list).
- **Admin**: rz-ops → Users → Educators card: `rzSupa.listEducators()`,
  `addEducator(email)` ("Promote to educator"), `removeEducator(email)`
  ("Demote"). Emails are lowercased and rendered escaped.
- **Retired**: `EDUCATOR_SEED_EMAILS`, `localStorage.rz_admin_educators` and the
  `rz-educators-changed` event. The key is deleted on load; any visitor could
  write it and become an educator.

Gate: `node tools/test-feature-overrides.mjs` (V4 forged list, A2 promote/demote).

### Badge convention (header dropdown)

The post-login header pill (`#rzDdBadge`) reflects the user's role:

| Role | Label | Background | Foreground |
|------|-------|------------|------------|
| `educator` | `EDUCATOR` | `rgba(8, 145, 178, 0.18)` (instrument-cyan) | `#67e8f9` |
| `pro` / `root` / others | tier `.toUpperCase()` | gradient purple | white |
| anonymous | hidden | — | — |

CSS rule (`.rz-dd-badge.educator`) is mirrored in **both** `styles.css`
**and** `styles-index.css` per the 2-stylesheet architecture rule.


## rz-ops admin console access (v3.57.1)

`rz-ops-p7x3k9m.html` does NOT trust `rz_premium_session`. Access = `rzSupa.getUser()` returns a user AND
`rzSupa.getProfile()` returns that user's own row with `tier === 'root'`. RLS gives the browser no write path to
`profiles` (tier changes only through `admin_set_tier()`), so the check cannot be satisfied from the client.
The obscure URL is not a control: the page is linked from the public changelog and the repo is public.
`js/rz-supabase.js` is a module and runs after inline scripts — wait for the `rz-supa-ready` event.
Anything a third party typed (Mayar payers, profile names) is written with `rzEsc()` or `textContent`, never raw into
`innerHTML`. Gate: `node tools/test-rz-ops-access.mjs` (A1-A3 access, X1 escaping, M1 390 px, E1 errors).

### rz-ops data: real or honest, never generated (v3.57.x)

Every number on the console comes from a source the page can read, or the page says there is none:

| View | Source | Rule |
|---|---|---|
| Dashboard KPIs, growth chart, tier donut, Users table | `rzSupa.listAllProfiles()` (root reads all `profiles` under RLS) | counts, sign-ups per UTC month and the month-over-month delta are computed from `tier` / `created_at` |
| PDF exports, scenarios saved, events by hour/action, activity feed, Audit Log | `rzSupa.listAuditLog(500)` (`audit_log`, written by `rz-scenario.js`) | newest 500 rows; 30-day windows |
| Revenue / MRR / churn, calculator runs, sessions, uptime, visitor geography | none | shown as "No data source"; payments live in Mayar Payments |
| Subscribers | `rzSupa.listSubscribers()` (`newsletter_subscribers`) | read-only; the empty state says nothing on the site writes the table |
| User Activity | `rz_user_events` in the admin's own localStorage | labelled "This browser only"; old generated rows (they carry `region`) are purged, nothing is seeded |

Accounts are created, re-tiered, reset and deleted only through the Supabase paths (`admin_set_tier` RPC,
`admin-users` Edge Function) from the Users tab. There is no Credentials tab and no in-browser create form.
`Math.random` must not feed any displayed value. A load or Supabase error is shown, never replaced by a number.
The clock starts after a root login; `rz-cookie-consent.js` is not loaded on the console.
Gate laws: D1 (numbers equal the stubbed rows), D1b (audit rows), D2 (two loads give identical text), D3 (no invented
revenue/uptime/session numbers), D4 (Supabase error visible), R1 (credentials/create form gone), S1 (sources named,
no seeding), X2 (profile names escaped), C1 (no cookie banner, no clock before login), V1 (anti-vibecode CSS).
`RZ_OPS_SHOTS=<dir>` also writes dashboard/users screenshots at 1440 and 390 px.

## rz-auth-gateway (worker-auth/) hardening — audit S12

The Cloudflare Worker in `worker-auth/` is NOT deployed (its KV id is a placeholder). These rules hold
before it ever is; `worker-auth/test/hardening-s12.test.mjs` fails if any of them is undone.

| Rule | Where | Why |
|---|---|---|
| `POST /auth/login` and `POST /admin/__seed` accept only `Content-Type: application/json` (415 otherwise) and an `Origin` in the worker's CORS allowlist (403 otherwise, missing Origin included). `POST /auth/logout` has no body: Origin rule only. | `refuseUnsafePost()` in `worker-auth/src/index.js` | A `text/plain` POST is a CORS "simple request": a third-party page could otherwise log a visitor into an attacker's account (login CSRF). |
| The seed token is sent in the `X-Seed-Token` header, never `?token=`, and compared with `constantTimeEqual()` (SHA-256 both sides, fixed 32-byte compare). | `handleSeed()`, `worker-auth/src/lib/crypto.js` | Query strings land in access logs, proxies and shell history; `!==` leaks the first differing position through timing. |
| The login limiter (5 / 15 min / IP) runs in the `LoginRateLimiter` Durable Object (`LOGIN_LIMITER` binding + migration in `wrangler.toml`), which serialises ticks per IP. | `worker-auth/src/lib/ratelimit.js` | KV has no compare-and-swap: the get → put counter lets a concurrent burst through (measured: 10 parallel attempts, 10 passed). |

**Known limitation:** without the `LOGIN_LIMITER` binding (unit tests, a bare `wrangler dev`) the limiter falls back
to the non-atomic KV counter and is also only eventually consistent across colos. Never deploy without the binding.
The Workers native Rate Limiting binding was not used: its period is 10 s or 60 s and its counters are per colo, so it
cannot express "5 per 15 minutes per IP".
