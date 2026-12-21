# UI Features Standardization

> **Created**: 2026-02-24
> **Applies to**: All article pages (article-1 through article-18) + geopolitics-1.html
> **Dependencies**: `styles.css` (global), `search-index.json`, Fuse.js CDN

---

> **Register update 2026-10-17 (v3.24.7) — read before using any visual pattern below.** The owner withdrew,
> between 2026-10-15 and 2026-10-17: the aurora/radial washes, the navy dark defaults, the pastel bento rotation,
> per-page/per-calculator accent hues, the serif display face, stat-tile strips, keyword marquees, hover lifts,
> coloured callout rails (including the 2 px "semantic rail") and card shine sweeps. The live register is
> graphite + ONE accent (signal amber) + IBM Plex Sans + 1 px hairlines; see `CLAUDE.md` "Canonical patterns",
> `standarization/ANTI_VIBECODE_STANDARD.md` §A27–34 and "Computed, not source", and
> `standarization/ARTICLE_PRODUCTION_STANDARD.md` for articles. Sections below that prescribe a withdrawn pattern
> are kept as history and are marked **WITHDRAWN**; behaviour sections (search, TOC, series nav, cookie consent,
> scroll-to-top, script placement) remain current.

## Overview

Seven UI features are implemented across all articles:

| # | Feature | Purpose | Effort |
|---|---------|---------|--------|
| 21 | Global Search | Navbar search with instant fuzzy results | Medium |
| 22 | Reading Progress Bar | Scroll progress indicator at top | Small |
| 23 | TOC Sidebar | Sticky table of contents with section highlighting | Medium |
| 24 | Series Navigation | Article series badge with prev/next links | Small |
| 28 | Cookie Consent Banner | GDPR-style cookie consent with GA toggle | Small |
| 29 | Reading Time Badge | Estimated reading time on article cards | Small |
| 30 | Scroll to Top Button | Fixed button to smooth-scroll to page top | Small |

---

## Feature 21: Global Search

### How It Works
- **Trigger**: Click search icon in navbar OR press `Ctrl+K` / `Cmd+K`
- **Engine**: Fuse.js v7.0.0 (CDN, loaded with `defer`)
- **Index**: `search-index.json` — 29 entries (18 articles + 7 calculators + 3 tools + geopolitics-1)
- **Matching**: Fuzzy search across title (0.4), description (0.25), keywords (0.25), category (0.1)
- **Threshold**: 0.35 fuzzy tolerance, minimum 2 character match length
- **Navigation**: Arrow keys to navigate, Enter to open, ESC to close
- **Results**: Max 8 shown, with icon (article number / category icon), title, description

### Enhanced Features (added 2026-02-25)

#### Hover Preview Panel
- **Width**: Modal expanded to 780px (from 600px); right-side preview pane is 220px
- **Content**: Hero image thumbnail, category, title, description, reading time badge
- **Trigger**: Hover on result item or keyboard-focus (arrow keys)
- **Mobile**: Hidden below 768px; modal reverts to 92vw

#### Match Highlighting
- **Config**: `includeMatches: true` in Fuse.js options
- **Rendering**: Match indices wrapped in `<mark class="search-highlight">`
- **Applied to**: title and description fields
- **Styling**: Yellow/amber in light mode, blue tint in dark mode

#### Category Filter Chips
- **Chips**: All | Articles | Calculators | Tools
- **Position**: Between search input and results area
- **Behavior**: Filter results by category; "All" shows everything
- **Active chip**: Accent color fill
- **Scrollable**: Horizontal scroll on mobile

#### Recent Searches
- **Storage**: `localStorage` key `rz-search-recent`, stores last 3 queries as JSON array
- **Display**: On empty modal open (no query), shows recent searches with clock icons
- **Save trigger**: When user clicks a result or presses Enter on focused result
- **Clear**: "Clear" button removes all recent searches

### CSS Classes
| Class | Purpose |
|-------|---------|
| `.nav-search-btn` | Search icon button in navbar |
| `.search-overlay` | Dark backdrop behind modal |
| `.search-modal` | Modal container (780px desktop, 92vw mobile) |
| `.search-input-wrap` | Input row with icon + kbd hint |
| `.search-input` | The text input |
| `.search-chips` | Category filter chip row |
| `.search-chip` | Individual filter chip button |
| `.search-chip.active` | Currently active filter |
| `.search-body` | Flex container for results + preview |
| `.search-results` | Scrollable results container |
| `.search-result-item` | Individual result link |
| `.search-result-icon` | Left icon (article number or category) |
| `.search-result-icon.calc` | Yellow icon for calculators |
| `.search-result-icon.tool` | Green icon for tools |
| `.search-result-title` | Result title |
| `.search-result-desc` | Result description |
| `.search-result-category` | Category label above title |
| `.search-highlight` | `<mark>` tag for fuzzy match highlighting |
| `.search-preview` | Right-side preview pane |
| `.search-preview.visible` | Preview pane shown state |
| `.search-preview-img` | Hero image thumbnail (16:9 aspect) |
| `.search-preview-cat` | Category label in preview |
| `.search-preview-title` | Title in preview |
| `.search-preview-desc` | Description in preview |
| `.search-preview-badge` | Reading time badge in preview |
| `.search-preview-empty` | Placeholder when no item hovered |
| `.search-recent` | Recent searches container |
| `.search-recent-header` | Header row (label + clear button) |
| `.search-recent-label` | "Recent" label |
| `.search-recent-clear` | Clear button |
| `.search-recent-item` | Individual recent search row |
| `.search-empty` | "No results" placeholder |
| `.search-footer` | Bottom bar with keyboard hints |
| `.search-kbd` | Keyboard shortcut badge styling |

### HTML Structure (in `<body>`, before navbar)
```html
<div class="search-overlay" id="searchOverlay"></div>
<div class="search-modal" id="searchModal">
    <div class="search-input-wrap">
        <svg>...</svg>
        <input class="search-input" id="searchInput" ...>
        <kbd class="search-kbd">ESC</kbd>
    </div>
    <div class="search-chips" id="searchChips">
        <button class="search-chip active" data-filter="all">All</button>
        <button class="search-chip" data-filter="articles">Articles</button>
        <button class="search-chip" data-filter="calculators">Calculators</button>
        <button class="search-chip" data-filter="tools">Tools</button>
    </div>
    <div class="search-body">
        <div class="search-results" id="searchResults">
            <div class="search-empty">Type to search across all content</div>
        </div>
        <div class="search-preview" id="searchPreview">
            <div class="search-preview-empty">Hover a result to preview</div>
        </div>
    </div>
    <div class="search-footer">
        <span><kbd>&uarr;&darr;</kbd> Navigate</span>
        <span><kbd>Enter</kbd> Open</span>
    </div>
</div>
```

### Navbar Button (between `</ul>` and theme-toggle)
```html
<button class="nav-search-btn" id="navSearchBtn" aria-label="Search" title="Search (Ctrl+K)">
    <svg>...</svg>
</button>
```

### Search Index Format (`search-index.json`)
```json
[
  {
    "id": 1,
    "title": "Article Title",
    "url": "article-1.html",
    "description": "Short description",
    "category": "Operations",
    "keywords": ["keyword1", "keyword2"],
    "image": "assets/article-1-cover.webp",
    "readingTime": 6
  }
]
```

**Fields**:
- `id`: Sequential integer
- `title`: Display title
- `url`: Relative URL
- `description`: Short summary (shown in results + preview)
- `category`: One of: Operations, Engineering, Policy, Analysis, Sustainability, Leadership, Business, Geopolitics, Calculator, Tool
- `keywords`: Array of 5-8 relevant terms
- `image`: Relative path to cover image (webp preferred), or `null` for tools/calculators without covers
- `readingTime`: Estimated reading time in minutes (integer)

### Category Filter Mapping
| Category value | Filter chip |
|----------------|-------------|
| Operations, Engineering, Policy, Analysis, Sustainability, Leadership, Business, Geopolitics | Articles |
| Calculator | Calculators |
| Tool | Tools |

### localStorage Keys
| Key | Purpose | Format |
|-----|---------|--------|
| `rz-search-recent` | Recent search queries | JSON array of up to 3 strings |

### Pages with Search (24 total)
article-1 through article-18, geopolitics-1, index.html, articles.html, geopolitics.html, insights.html, datacenter-solutions.html

### When Adding New Articles
1. Add entry to `search-index.json` with next sequential ID (include `image` and `readingTime`)
2. Include 5-8 relevant keywords
3. Copy the search modal HTML block (overlay + modal with chips + preview) from any existing article
4. Copy the search IIFE `<script>` block from any existing article
5. Category options: Operations, Engineering, Policy, Analysis, Sustainability, Leadership, Business, Geopolitics, Calculator, Tool

---

## Feature 22: Reading Progress Bar

### How It Works
- 4px gradient bar fixed to viewport top (`z-index: 9999`)
- Width updates via `requestAnimationFrame` on scroll (passive listener)
- Light mode: gold → orange → coral gradient with glow
- Dark mode: blue → gold → orange gradient with glow

### CSS Classes
| Class | Purpose |
|-------|---------|
| `.scroll-progress` | The progress bar element (already in styles.css since initial build) |

### HTML (first element after `<body>`)
```html
<div class="scroll-progress" id="scrollProgress"></div>
```

### JS Logic
```javascript
var pct = (scrollTop / (docHeight - windowHeight)) * 100;
bar.style.width = Math.min(pct, 100) + '%';
```

---

## Feature 23: TOC Sidebar

### How It Works
- **Desktop (>1440px)**: Fixed sidebar on LEFT, vertically centered (`top: 50%`)
- **Tablet/small desktop (<1440px)**: Sidebar hidden; floating toggle button at `bottom: 90px, left: 16px`
- **Mobile**: Toggle opens bottom drawer with full TOC list
- **Active highlighting**: `IntersectionObserver` with `rootMargin: '-80px 0px -70% 0px'`
- **Auto-generation**: JS scans `h2[id]` elements; if none found, auto-generates IDs from all H2s in `.article-body`

### H2 ID Patterns Supported
| Pattern | Articles |
|---------|----------|
| `section-#` (hyphen) | 1, 5, 9, 13, 17 |
| `sec#` (short) | 2 |
| `section#` (no hyphen) | 18 |
| Auto-generated `toc-section-#` | geopolitics-1 (no IDs on H2s) |

### CSS Classes
| Class | Purpose |
|-------|---------|
| `.toc-sidebar` | Fixed sidebar container |
| `.toc-sidebar.visible` | Shown when article content is in viewport |
| `.toc-sidebar-label` | "On this page" label |
| `.toc-sidebar-list` | UL container |
| `.toc-sidebar-item` | LI wrapper |
| `.toc-sidebar-link` | Anchor link |
| `.toc-sidebar-link.active` | Currently visible section |
| `.toc-sidebar-num` | Section number span |
| `.toc-mobile-toggle` | Floating button (mobile/tablet) |
| `.toc-mobile-backdrop` | Dark backdrop for drawer |
| `.toc-mobile-drawer` | Bottom sheet drawer |
| `.toc-mobile-drawer.active` | Drawer open state |
| `.toc-drawer-header` | Drawer title row |
| `.toc-drawer-close` | Close button |
| `.toc-mobile-list` | UL in drawer |

### Position Coordination with Share Buttons
- **Desktop**: TOC sidebar LEFT (`left: 20px`), share buttons RIGHT (`right: 20px`)
- **Mobile**: TOC toggle at `bottom: 90px` (above share bottom bar at `bottom: 0`)
- Share button tooltips point LEFT (`.share-btn::after { right: calc(100% + 12px) }`)

### HTML Structure (in `<body>`, before navbar)
```html
<nav class="toc-sidebar" id="tocSidebar" aria-label="Table of Contents">
    <div class="toc-sidebar-label">On this page</div>
    <ul class="toc-sidebar-list" id="tocSidebarList"></ul>
</nav>

<button class="toc-mobile-toggle" id="tocMobileToggle">...</button>
<div class="toc-mobile-backdrop" id="tocMobileBackdrop"></div>
<div class="toc-mobile-drawer" id="tocMobileDrawer">
    <div class="toc-drawer-header">...</div>
    <ul class="toc-mobile-list" id="tocMobileList"></ul>
</div>
```

---

## Feature 24: Series Navigation

### How It Works
- Horizontal bar between hero section and article content
- Shows: series badge (article number), series name, prev/next links
- Disabled state (`.series-link.disabled`) for first/last articles
- Responsive: collapses to compact layout on mobile (<640px)

### Series Data
| File | Series | Number | Prev | Next |
|------|--------|--------|------|------|
| article-1.html | Engineering Journal | 1 of 18 | — | article-2 |
| article-2.html | Engineering Journal | 2 of 18 | article-1 | article-3 |
| ... | ... | ... | ... | ... |
| article-18.html | Engineering Journal | 18 of 18 | article-17 | — |
| geopolitics-1.html | Global Analysis | 1 of 1 | — | — |

### CSS Classes
| Class | Purpose |
|-------|---------|
| `.series-nav` | Container bar |
| `.series-badge` | Left section with number + series name |
| `.series-badge-icon` | Numbered square |
| `.series-title` | Article title (hidden on mobile) |
| `.series-links` | Right section with nav links |
| `.series-link` | Prev/Next link |
| `.series-link.disabled` | Greyed out, non-clickable |

### HTML Placement
Inserted after the hero `</section>` (or `</header>` for article-18):
```html
<div class="series-nav" style="margin-top: 1rem;">
    <div class="series-badge">
        <span class="series-badge-icon">01</span>
        Engineering Journal &mdash; Article 1 of 18
    </div>
    <span class="series-title"></span>
    <div class="series-links">
        <span class="series-link disabled">...</span>
        <a href="article-2.html" class="series-link">...</a>
    </div>
</div>
```

---

## Adding Features to a New Article

When creating a new article (e.g., article-19.html):

1. **In `<head>`**: Add `<script src="https://cdn.jsdelivr.net/npm/fuse.js@7.0.0" defer></script>`
2. **After `<body>`**: Add scroll-progress div, search overlay/modal, TOC sidebar, mobile TOC elements
3. **In navbar**: Add search button before theme-toggle
4. **After hero section**: Add series nav with correct numbering
5. **Before `</body>`**: Add the 3 JS script blocks (progress, TOC, search)
6. **Update `search-index.json`**: Add new entry with ID 30+
7. **Update article-18.html**: Change series nav "Next" from disabled to linking to article-19

### JS Script Order (before `</body>`)
1. Reading Progress Bar (scroll listener)
2. TOC Sidebar (IntersectionObserver)
3. Global Search (Fuse.js)

---

---

## Feature 28: Cookie Consent Banner — SHARED ENGINE (v1.54.3)

### How It Works
**One shared engine: `js/rz-cookie-consent.js`** (`<script src="js/rz-cookie-consent.js?v=…" defer>`).
It self-injects the banner markup (`#cookieBanner.rz-cookie-banner`) + CSS (`<style id="rz-cookie-css">`)
and owns all state. NEVER re-add a per-page inline banner/handler/CSS — 115 divergent inline copies
(3 markup/CSS variants) were removed in v1.54.3 by `tools/rollout-cookie-consent.py`.

- Guard `window.__rzCookieConsent` (double-load safe)
- Starts hidden; shown only if `localStorage.getItem('rz_cookie_consent')` is null (legacy `cookieConsent` key migrated on read)
- **Accept**: `rz_cookie_consent = 'accepted'`, hides banner
- **Decline**: `rz_cookie_consent = 'declined'`, hides banner, disables GA (`window['ga-disable-G-GED7FX8RTV'] = true`)
- On any decision dispatches `rz-cookie-consent` CustomEvent on `document` (detail = value) —
  first-visit features (e.g. spares guided tour) MUST sequence on this event instead of racing the banner
- Adopts legacy `#cookieBanner` markup if a page still carries one (adds `hidden`, binds all button variants)
- **Localization**: define `window.RZ_COOKIE_TEXT = {msg, more, accept, decline, policyHref}` inline BEFORE
  the script tag (`/id/` pages do this in Indonesian)
- Per-page `<head>` GA gating snippets read the same key pre-GA-load and stay inline — leave them

### CSS Classes (injected by the engine)
| Class | Purpose |
|-------|---------|
| `.rz-cookie-banner` | Fixed bottom banner container |
| `.rz-cookie-banner.hidden` | Hidden state (translateY 100%, pointer-events none) |
| `#cookieAccept` / `#cookieDecline` | Action buttons (blue accept / muted decline, dark-theme aware) |

### localStorage Key
- **Key**: `rz_cookie_consent` — values `'accepted'` or `'declined'` (legacy `cookieConsent` auto-migrated)

### Deployed On
Every page (root + `/id/`). E2E harness: `tools/_cookie_e2e.mjs` (first-visit accept/decline, GA disable,
returning-visitor, `/id/` localization, legacy-key migration, spares tour sequencing).

---

## Feature 29: Reading Time Badge

### How It Works
- Clock icon + "X min" text shown in article card meta row on `articles.html`
- Positioned between the date span and "Read →" link
- Reading time calculated at 200 words/minute from article content word counts

### CSS Classes (defined inline in `articles.html`)
| Class | Purpose |
|-------|---------|
| `.article-card-readtime` | Badge container (flex, 0.72rem) |

### Reading Times
| Article | Time |
|---------|------|
| 1 | 34 min |
| 2 | 16 min |
| 3 | 32 min |
| 4 | 34 min |
| 5 | 33 min |
| 6 | 30 min |
| 7 | 35 min |
| 8 | 30 min |
| 9 | 10 min |
| 10 | 16 min |
| 11 | 15 min |
| 12 | 24 min |
| 13 | 31 min |
| 14 | 26 min |
| 15 | 35 min |
| 16 | 20 min |
| 17 | 32 min |
| 18 | 17 min |

### When Adding New Articles
Add a `<span class="article-card-readtime">` with clock SVG between the date and "Read →" spans.

---

## Feature 30: Scroll to Top Button

### How It Works
- Fixed 44px circle button at bottom-right corner
- Hidden by default (`opacity: 0, visibility: hidden`)
- Shows (`.visible` class) after scrolling 500px, via `requestAnimationFrame`-throttled scroll listener
- Click triggers `window.scrollTo({ top: 0, behavior: 'smooth' })`

### CSS Classes
| Class | Purpose |
|-------|---------|
| `.scroll-top-btn` | Button container |
| `.scroll-top-btn.visible` | Shown state |

### Position Coordination
| Viewport | Position | Notes |
|----------|----------|-------|
| Desktop (>1024px) | `bottom: 24px; right: 24px` | Clear of all other elements |
| Mobile (≤1024px) | `bottom: 90px; right: 16px` | Above share bottom bar; TOC toggle is on LEFT |

### Deployed On
Same 29 files as cookie banner.

---

## CRITICAL: Section Tag Balance When Adding Content (lesson 2026-02-28)

When inserting new accordion items or content blocks into existing `<section>` containers:

1. **Insert BEFORE the closing `</section>` tag**, not after it
2. If the insertion replaces a comment marker (e.g., `<!-- SECTION 4 -->`), ensure the replacement does NOT include extra `</section>` tags that create mismatches
3. **Always validate section balance** after insertion:
   ```bash
   grep -c '<section' file.html    # count opens
   grep -c '</section>' file.html  # count closes — must match
   ```
4. **Real-world bug (2026-02-28)**: Adding altitude calculator + quiz to TC 9.9 section placed them AFTER `</section>` instead of BEFORE. Same happened with GPU specs in Cooling section. Result: 16 opens vs 18 closes — orphaned content outside any section.

---

## CRITICAL: Script Placement Rules

> **Lesson learned 2026-02-25**: A batch insertion of Feature 22/23/21 scripts broke Pro mode, PDF export, and calculator JS across 17 articles because scripts were inserted INSIDE calculator IIFEs instead of AFTER them.

### Rule 1: Feature scripts MUST be in separate `<script>` blocks
```
WRONG:
<script>
  (function(){ /* calculator IIFE */
    ...
    <!-- Feature 22 -->     <-- BREAKS EVERYTHING
    <script>...</script>
    ...
  })();
</script>

CORRECT:
<script>
  (function(){ /* calculator IIFE */ })();
</script>
<!-- Feature 22 -->
<script>(function(){ /* reading progress */ })();</script>
<!-- Feature 23 -->
<script>(function(){ /* TOC sidebar */ })();</script>
<!-- Feature 21 -->
<script>(function(){ /* global search */ })();</script>
```

### Rule 2: Never place `</script>` inside JS string literals
The HTML parser terminates `<script>` blocks at the FIRST `</script>` it encounters, regardless of JS string context. Use `<\/script>` or string concatenation instead.

**Real-world bug (fixed 2026-02-27)**: `tia-942-checklist.html` and `tier-advisor.html` had cookie consent HTML (including `<script>...</script>`) concatenated into the PDF export string (`html += '...'`). The `</script>` inside the string closed the MAIN script block, breaking all functions defined after it (auth, tooltips, DOMContentLoaded). Fix: move cookie HTML+JS to a separate block after the main `</script>`, matching the roi-calculator.html pattern.

### Rule 3: Multi-line strings in JS must use backticks or concatenation
Single-quoted strings (`'...'`) cannot contain raw newlines. If a batch script splits a string across lines, it creates "Invalid or unexpected token" errors.

### Rule 4: PDF export functions write to new windows
Calculator PDF export functions use `w.document.write(html)` where `html` is a string built via concatenation. Never insert code between the string building and `w.document.write()` call.

### Rule 5: Validate after batch edits
After any batch modification across articles, run this Node.js check:
```js
// Extracts all <script> blocks and parses them
const scriptRegex = /<script>([\s\S]*?)<\/script>/g;
let match;
while ((match = scriptRegex.exec(html)) !== null) {
    try { new Function(match[1]); }
    catch(e) { console.error("Syntax error at line " + lineNum); }
}
```

### Script Order in Articles
1. `<script src="script.min.js">` — Shared utilities
2. `<script>` — Free calculator IIFE
3. `<script>` — Pro Mode calculator IIFE (exports `window.switchXxxMode`, `window.exportXxxPDF`)
4. `<!-- Feature 22 -->` `<script>` — Reading Progress Bar
5. `<!-- Feature 23 -->` `<script>` — TOC Sidebar
6. `<!-- Feature 21 -->` `<script>` — Global Search
7. `<script>` — Tooltip positioning
8. `<script>` — Newsletter subscription
9. `<script src="auth.js">` — Authentication module
10. `<script src="rz-tracker.js">` — Analytics tracker
11. `<script>` — Cookie consent + scroll-to-top

---

## Calculator Disclaimer Standard

### Requirement
ALL pages with calculators MUST have a disclaimer block. This includes:
- 9 standalone calculator pages (pue, capex, opex, roi, carbon-footprint, datahallAI, dc-conventional, tia-942-checklist, tier-advisor)
- ALL 18 article-embedded calculators (articles 1-18)

### Placement
- **Standalone pages**: Before the `<!-- Footer -->` section
- **Article-embedded**: After the benchmark-meta/privacy-badge div, before the calculator container's closing `</div>` or before the next `<h2>` section

### Light/Dark Mode Contrast (added 2026-02-26)

Disclaimers use the `.calc-disclaimer` CSS class (defined in `styles.css`) with semantic sub-classes:
- `.disc-title` — heading text
- `.disc-text` — body paragraphs
- `.disc-fine` — fine print paragraph

**Light mode** (default): `#f1f5f9` bg, `#475569` text, `#1e293b` strong — high contrast on white.
**Dark mode** (`[data-theme="dark"]`): `rgba(30,41,59,0.6)` bg, `#94a3b8` text, `#cbd5e1` strong.

CSS uses `!important` to override legacy inline color styles on older disclaimers. Standalone calculator pages (which don't load `styles.css`) have the light-mode CSS inlined in their `<style>` block.

### HTML Template
```html
<div class="calc-disclaimer" style="border-radius:12px;padding:1.25rem 1.5rem;margin-top:1.5rem;">
    <div style="display:flex;align-items:flex-start;gap:0.75rem;">
        <div style="color:#f59e0b;font-size:1rem;margin-top:2px;flex-shrink:0;">
            <i class="fas fa-triangle-exclamation"></i>
        </div>
        <div>
            <div class="disc-title" style="font-weight:700;font-size:0.8rem;margin-bottom:0.5rem;">
                Disclaimer &amp; Data Sources
            </div>
            <p class="disc-text" style="font-size:0.72rem;line-height:1.65;margin:0 0 0.5rem 0;">
                This calculator is provided for <strong>educational and
                estimation purposes only</strong>. Results are approximations based on industry
                benchmarks and publicly available data. They should not be used as the sole basis for investment,
                procurement, or engineering decisions. Always consult qualified professionals for site-specific analysis.
            </p>
            <p class="disc-text" style="font-size:0.72rem;line-height:1.65;margin:0 0 0.5rem 0;">
                <strong>Algorithm &amp; methodology sources:</strong>
                [SPECIFIC SOURCES FOR THIS CALCULATOR]
            </p>
            <p class="disc-text" style="font-size:0.72rem;line-height:1.65;margin:0 0 0.5rem 0;">
                All calculations are performed entirely in your browser. No data is transmitted
                to any server. See our <a href="privacy.html" style="text-decoration:underline;">Privacy Policy</a> for details.
            </p>
            <p class="disc-fine" style="font-size:0.68rem;line-height:1.5;margin:0;">
                By using this tool you agree to our
                <a href="terms.html" style="text-decoration:underline;">Terms of Service</a>.
                All content on ResistanceZero is independent personal research.
                This site does not represent any current or former employer.
            </p>
        </div>
    </div>
</div>
```

### Per-Calculator Sources
| Calculator | Algorithm Sources |
|-----------|-----------------|
| PUE (standalone + article-9) | ASHRAE TC 9.9, Green Grid, ISO/IEC 30134-2, Uptime Institute 2024 |
| CAPEX | Turner & Townsend, JLL, Uptime Institute Tier Standards, CBRE |
| OPEX | Uptime Institute, US EIA, BLS, JLL, CBRE, IEC 62040 |
| ROI | NPV DCF, IRR Newton-Raphson, Uptime Institute, JLL, CBRE |
| Carbon Footprint | GHG Protocol Scope 1/2/3, IEA, EPA eGRID, SBTi |
| AI Data Hall | ASHRAE TC 9.9, OCP, NVIDIA DGX, Uptime Institute, Green Grid |
| DC Conventional | ASHRAE TC 9.9, Uptime Institute Tier I-IV, IEC 62040, TIA-942 |
| TIA-942 Checklist | TIA-942-B, Uptime Institute, BICSI 002-2019 |
| Tier Advisor | Uptime Institute Tier Classification, TIA-942, IEEE 493 |
| Maturity (article-1) | Uptime Institute 2023-2024, EN 50600, ISO 55001 |
| Alarm (article-2) | ISA-18.2-2022, EEMUA 191, IEC 62682, Poisson/Erlang-C |
| Maintenance (article-3) | Palmer (2006), Smith & Hinchcliffe (2004), RCM III |
| MTTR (article-4) | 5-phase MTTR decomposition, IEEE 493, vendor mobilization |
| Tech Debt (article-5) | NIST Weibull, ISO 55001, Uptime Institute 2023 |
| RCA (article-6) | DOE-HDBK-1208, Leveson STAMP 2011, ISO 45001 |
| Resilience (article-7) | Hollnagel 2014, EN 50600, Uptime Institute 2023 |
| Safety Culture (article-8) | Hudson Safety Maturity Model 2007, Westrum 2004, Reason 1997, Uptime Institute 2023-2024 |
| Water Consumption (article-10) | WRI Aqueduct 4.0, ASHRAE TC 9.9, WUE/PUE industry metrics, IEA 2025 |
| Electricity Impact (article-11) | IEA Energy & AI 2025, Monte Carlo 10K, NPV 10-year @ 8%, 6 SEA country grid data |
| Availability (article-13) | Uptime Institute Tier I-IV, IEEE 1584-2018, EU AI Act Art 13 |
| Community Impact (article-14) | IEA 2025, McKinsey DC economy model, multi-factor community impact scoring |
| Service Revenue (article-15) | Uptime Institute 2024, CBRE, JLL, Schneider Electric WP37, regional labor indices |
| Bubble Risk (article-16) | Synergy Research M&A data, JLL vacancy metrics, Monte Carlo 10K, pricing models |
| Opportunity Stack (article-17) | McKinsey DC economy, Uptime Institute staffing forecast, JLL, NPV/IRR analysis |
| AI Factory Readiness (article-18) | NVIDIA DGX specs, OCP cooling standards, ASHRAE TC 9.9, Uptime Institute Tier I-IV |

---

## Calculator Hero Section Standard

> **Added**: 2026-02-28

### Requirement
ALL standalone calculator pages MUST have a hero section with three components:
1. **Hero image** (WebP, `loading="lazy"`)
2. **About/Brief box** (page-accent-colored info box)
3. **Quick stats** (4 stat pills)

### Deployed On
All 9 standalone calculator pages: pue, capex, opex, roi, carbon-footprint, datahallAI, dc-conventional, tia-942-checklist, tier-advisor.

### Hero Image Rules
- **Format**: WebP (convert from PNG/JPG with Pillow `quality=80`, typically 90-96% size reduction)
- **Location**: `assets/[calculator-name]-hero.webp`
- **HTML**: Max-width 800px container with accent-colored border, rounded corners, lazy loading
- **Alt text**: Descriptive, includes calculator name and key feature

> **v1.99.x supersedes the frame on image-hero calculators — see [Feature 34](#feature-34-hero-image-blur-letterbox--shared-engine-v199x).** Mark the hero `<img data-rz-hero …>` and load `js/rz-hero-fit.js`. The shared module REPLACES this lone 800px wrapper with a `.rz-hero-fit` blur-letterbox box (default width 1400px, `data-rz-hero-width` to override) so the whole image sits `object-fit:contain` (never stretched/cropped) over a blurred fill. The static 800px `<div>` below is still the correct authoring markup — the module re-frames it at runtime. Guard: `tools/audit-hero-images.mjs --strict`.

```html
<div style="max-width:800px;margin:1.5rem auto;border-radius:16px;overflow:hidden;box-shadow:0 8px 30px rgba(0,0,0,0.12);border:1px solid rgba(ACCENT_RGB,0.15);">
    <img src="assets/[name]-hero.webp" alt="[Descriptive alt text]" style="width:100%;height:auto;display:block;" loading="lazy">
</div>
```

### About/Brief Box Rules
- **Position**: Between hero image and quick-stats
- **Heading**: "About This Calculator" (or "What is [X]?" for concept-specific tools like PUE)
- **Accent color**: Match the page's accent color (green for carbon, blue for ROI, cyan for PUE, etc.)
- **Content**: 2-3 paragraphs covering:
  1. Why this metric/analysis matters, with industry context and numbers
  2. What the calculator models (tabs, features, methodology)
  3. Data sources and standards referenced
- **No asterisks/bold markdown** — use `<strong>` tags inline

```html
<div style="max-width:800px;margin:0 auto 1.5rem;text-align:left;padding:1.25rem 1.5rem;background:rgba(ACCENT_RGB,0.04);border:1px solid rgba(ACCENT_RGB,0.12);border-radius:12px;">
    <h3 style="font-size:0.95rem;font-weight:700;color:DARK_ACCENT;margin-bottom:0.5rem;display:flex;align-items:center;gap:8px;">
        <i class="fas fa-info-circle" style="color:ACCENT;"></i> About This Calculator
    </h3>
    <p style="font-size:0.85rem;color:var(--text-secondary);line-height:1.7;margin:0 0 0.75rem 0;">...</p>
    <p style="font-size:0.85rem;color:var(--text-secondary);line-height:1.7;margin:0 0 0.5rem 0;">...</p>
    <p style="font-size:0.85rem;color:var(--text-secondary);line-height:1.7;margin:0;">...</p>
</div>
```

### Per-Calculator Accent Colors — WITHDRAWN 2026-10-17 (one accent site-wide; the table is history)

| Calculator | Accent RGB | Dark Accent | Border Color |
|-----------|-----------|-------------|-------------|
| PUE | `6,182,212` | `#164e63` | cyan |
| CAPEX | `245,158,11` | `#92400e` | amber |
| OPEX | `16,185,129` | `#065f46` | emerald |
| ROI | `59,130,246` | `#1d4ed8` | blue |
| Carbon Footprint | `34,197,94` | `#15803d` | green |
| TIA-942 | `16,185,129` | `#065f46` | emerald |
| Tier Advisor | `99,102,241` | `#3730a3` | indigo |
| DataHall AI | `139,92,246` | `#5b21b6` | purple |
| DC Conventional | `6,182,212` | `#164e63` | cyan |

### Hero Image Assets

| Calculator | Asset Path | Format | Size |
|-----------|-----------|--------|------|
| PUE | `assets/pue-calculator-hero.jpg` | JPG | — |
| Carbon Footprint | `assets/carbon-footprint-hero.webp` | WebP | 291 KB |
| ROI | `assets/roi-calculator-hero.webp` | WebP | 611 KB |
| TIA-942 | `assets/tia-942-hero.jpg` | JPG | — |
| CAPEX | `assets/capex-og.jpg` | JPG (OG only) | — |
| OPEX | `assets/opex-og.jpg` | JPG (OG only) | — |

### Section Order in Hero
```
1. .hero-badge (icon + label)
2. h1 (calculator title)
3. p (one-line description)
4. Hero image (WebP, lazy)
5. About box (2-3 paragraphs)
6. .quick-stats (4 pills)
```

---

## Facility Type Selector Standard (TIA-942)

> **Added**: 2026-02-28

The TIA-942 checklist supports 5 facility types alongside 4 tier levels. Each checklist item has a `dcTypes` array property filtering visibility per DC type.

### DC Types
| ID | Label | Icon | Color |
|---|---|---|---|
| `ent` | Enterprise | `fa-building` | `#3b82f6` |
| `colo` | Colocation | `fa-city` | `#64748b` |   <!-- v3.6.1: was #8b5cf6 -->
| `hyper` | Hyperscale/Cloud | `fa-cloud` | `#06b6d4` |
| `edge` | Edge/Micro | `fa-microchip` | `#f59e0b` |
| `mod` | Modular/Prefab | `fa-cube` | `#10b981` |

### UI Pattern
- Pill-bar selector matching tier selector visual language
- Label above bar with icon (reuses `.dctype-label` class)
- Active button: white bg + shadow + accent border
- Mobile: wraps 2 per row at `max-width:768px`
- Hidden in print CSS

### Data Model
- `DC_ALL = ['ent','colo','hyper','edge','mod']` constant for items applying to all types
- Each item: `dcTypes: DC_ALL` or subset (e.g., `['ent','colo','hyper']`)
- Helpers: `getFilteredItems(catId)`, `getAllFilteredItems()` filter by both `currentTier` and `currentDcType`
- All scoring, charts, Monte Carlo, PDF export use dcType-aware filters

### Item Counts at Tier 3
| Type | Items |
|---|---|
| Enterprise | 59 |
| Colocation | 64 |
| Hyperscale | 65 |
| Edge | 31 |
| Modular | 38 |

### Lessons Learned
- **Selector labels must be consistent** — if one selector has a label, all should
- **Results panel needs context** — add metric box for selected filter so scrolled-down users know context
- **Dynamic hero stats** — update item count and type label via `calculate()` on every filter change
- **PDF KPI orphan cards** — when adding Nth KPI card to a grid, use `grid-column:span 2` or switch columns to avoid orphan. Never leave a cell alone in a row
- **`cat-body` max-height** — with 85 items, bump accordion max-height to 3000px

---

## Dark Mode Support

All features support dark mode via `[data-theme="dark"]` selectors:
- Search modal: `#1e293b` background
- TOC sidebar links: `var(--light-blue)` active color
- Series nav: Blue-tinted glassmorphic background
- Progress bar: Blue → gold → orange gradient
- Cookie banner: `rgba(30,41,59,0.92)` background
- Scroll-to-top: `#3b82f6` background, `#60a5fa` on hover

## Files Modified

| File | What Changed |
|------|-------------|
| `styles.css` | +520 lines: search, TOC sidebar, series nav CSS; +90 lines: cookie, scroll-top, readtime |
| `search-index.json` | 29-entry search index with image + readingTime fields |
| `article-1.html` through `article-18.html` | +321 lines each: HTML elements + JS; +cookie/scroll-top snippet |
| `geopolitics-1.html` | +321 lines: same features; +cookie/scroll-top snippet |
| `articles.html` | Reading time badges in all 18 article cards; +cookie/scroll-top snippet |
| `index.html`, `insights.html`, `geopolitics.html`, etc. | +cookie/scroll-top snippet |
| Calculator pages (5 files) | +cookie/scroll-top snippet |

---

## New Features (March 2026 Growth Plan)

### Gamification System

**Files**: `achievements.html` (865 lines), `rz-gamification.js` (252 lines)

| Component | Description |
|-----------|-------------|
| **Achievement Page** | 17 badges across 5 categories (Explorer, Calculator Pro, Knowledge Seeker, Standards Expert, Community). Slate #64748b theme (v3.6.1 — the purple #8b5cf6 it was written against is banned). Responsive grid with lock/unlock animations. |
| **Tracker Script** | `rz-gamification.js` — lightweight vanilla JS loaded after auth.js. Auto-tracks page visits, calculator usage, article reads, shares. Toast notifications on unlock. |
| **Knowledge Levels** | Novice (0-3) → Technician (4-6) → Engineer (7-10) → Architect (11-14) → Master (15-17) |
| **localStorage Keys** | `rz_pages_visited`, `rz_calcs_used`, `rz_articles_read`, `rz_shares`, `rz_achievements`, `rz_used_dark` |

**Integration**: Add `<script src="rz-gamification.js"></script>` after auth.js on pages where tracking is desired.

### Interactive Infographics

**Files**: 3 self-contained pages with CSS-only animations and lightweight JS interactivity.

| Page | Theme | Key Feature |
|------|-------|-------------|
| `infographic-pue-global.html` | Emerald #10b981 | Animated PUE bar chart, timeline, interactive PUE slider |
| `infographic-dc-cost-breakdown.html` | Amber #f59e0b | SVG donut chart ($10M breakdown), tier comparison cards |
| `infographic-dc-sustainability.html` | Cyan #06b6d4 | Gauge charts, WUE comparison, Green Score Calculator |

**Design standards**: CSS-only animations (no Chart.js), dark/light mode, share buttons (X/LinkedIn/Facebook/Copy), FAQPage schema.

### Multilingual Support (Bahasa Indonesia)

**Directory**: `id/` (3 pages: `index.html`, `artikel.html`, `glosarium.html`)

| Standard | Implementation |
|----------|---------------|
| **hreflang** | `<link rel="alternate" hreflang="id" href="/id/...">` + `<link rel="alternate" hreflang="en" href="/...">` |
| **Canonical** | Points to Indonesian URL (`/id/...`) |
| **Language toggle** | ID/EN switch in navbar |
| **Technical terms** | Kept in English where standard (PUE, UPS, CAPEX, etc.) |
| **Cookie/footer** | Translated to Indonesian |

**Adding new languages**: Create `/{lang}/` directory, follow same pattern, add hreflang cross-references on both language versions.

---

## Lessons Learned — Navbar & Dark Mode Consistency (2026-03-24)

### Issue 1: DC Solutions Dropdown Out of Sync Across Pages

**Bug**: The Type A navbar dropdown (`.nav-menu` + `.dropdown-menu`, used on 63+ content pages) had 3 different versions:
- Old: PUE Calculator, Power Calculator, Cooling Calculator, TIA-942 Checklist (articles 21-25)
- Newer: CAPEX, OPEX, DC MOC (most articles)
- Newest: Added TCO Calculator, Market Tracker, ROI Calculator (only on DC Solutions page itself)

**Root cause**: Dropdowns are hardcoded in each HTML file. No shared component or template system.

**Fix applied**: Python script to batch-update all 65 files (63 Type A + 2 subdirectory pages) with one standardized dropdown.

**Prevention rules**:
1. When adding a new calculator or tool page, update the dropdown in ALL pages — not just the DC Solutions landing page
2. Use this grep command to verify consistency: `grep -l "dropdown-menu" *.html | xargs grep -c "tco-calculator" | grep ":0"` (shows files missing the new entry)
3. The standardized dropdown items (as of 2026-03-24) are:
   - DC Solutions Hub | DC AI/HPC | DC Conventional | TCO Calculator | CAPEX Calculator | OPEX Calculator | ROI Calculator | Market Tracker | DC MOC
4. Subdirectory pages (`embed/`, `id/`) use `../` relative paths — update them separately

### Issue 2: News Ticker Dark Mode Invisible Text

**Bug**: The "Latest" ticker on `index.html` showed invisible text in dark mode. Only the "LATEST" label badge was visible.

**Root cause**: `.ticker-item` uses `color: var(--gray-700)` which is dark in both light and dark modes. The dark mode override section in `styles.css` only styled `.news-ticker-container`, `.ticker-glow`, and `.ticker-wrapper::before` — but NOT the actual text elements (`.ticker-item`, `.ticker-item-title`, `.ticker-item-date`, `.ticker-item::before`).

**Additional root cause**: `index.html` uses a separate `styles-index.css` / `styles-index.min.css`, NOT the main `styles.css`. Dark mode fixes must be applied to BOTH files.

**Fix applied**: Added dark mode overrides for all ticker text elements in both `styles.css` and `styles-index.css`:
```css
[data-theme="dark"] .ticker-item { color: #e2e8f0; }
[data-theme="dark"] .ticker-item:hover { color: #22d3ee; }
[data-theme="dark"] .ticker-item-date { color: #94a3b8; border-left-color: rgba(255,255,255,0.15); }
[data-theme="dark"] .ticker-item::before { background: #22d3ee; }
```

**Prevention rules**:
1. **ALWAYS test dark mode** when adding any visible element. If it has text, it needs `[data-theme="dark"]` overrides
2. **Never assume `var(--gray-700)` works in dark mode** — CSS custom properties may not auto-invert
3. **`styles-index.css` is a separate file** — changes to `styles.css` dark mode do NOT automatically propagate. Always update both, then rebuild with `npx cleancss`
4. After any CSS change: rebuild BOTH `styles.min.css` AND `styles-index.min.css`

### Issue 3: News Ticker Not Auto-Updating

**Bug**: The ticker showed only articles 11-13 (Feb 2026) while articles 14-25, FF-1/2/3, geopolitics series, and new tools existed.

**Root cause**: Ticker items are hardcoded HTML, not dynamically generated from `search-index.json`.

**Fix applied (2026-03-24)**: Replaced hardcoded ticker with dynamic engine that fetches `search-index.json` on page load, sorts by date descending, and shows the 8 most recent items. Duplicates for infinite scroll are auto-generated.

**How it works now**:
1. On page load, `fetch('search-index.json')` gets all content entries
2. Filters to entries with a `date` field
3. Sorts by date descending (newest first)
4. Takes top 8 items, builds ticker HTML + duplicates for seamless scroll
5. Sets animation duration based on content width
6. Fallback: if fetch fails, shows "Browse all articles and tools" link

**When publishing new content**: Just add the entry to `search-index.json` with a `date` field — the ticker auto-updates. No HTML editing needed.

**Required `search-index.json` fields for ticker**:
```json
{
  "title": "Article Title",
  "url": "article-N.html",
  "date": "2026-03-24",
  "category": "Article"
}
```
If `category` is "Calculator" or "Tool", the ticker prefixes "NEW: " to the title.

### Issue 4: Separate CSS Files for Index vs Articles

**Key awareness**: The site uses TWO stylesheet systems:
| File | Used by | Size |
|------|---------|------|
| `styles.css` / `styles.min.css` | All article pages, calculators, tools | ~123 KB |
| `styles-index.css` / `styles-index.min.css` | `index.html` only | ~86 KB |

The index uses a separate stylesheet for performance (smaller CSS = faster FCP). But this means:
- Dark mode fixes must be applied to BOTH files
- New component styles (e.g., search modal) must exist in BOTH files
- After any CSS edit, rebuild BOTH: `npx cleancss styles.css -o styles.min.css && npx cleancss styles-index.css -o styles-index.min.css`

### Navbar Brand Consistency (datacenter-solutions.html)

The DC Solutions page used a text-based "DC" logo that was disproportional. Fixed to use `favicon-32.png` matching the site's visual identity. When creating new pages with Type B navbar, use the favicon or profile photo — not text-based logos that break at different viewport sizes.

---

## Lessons Learned — 2026-04-03

### CSS Code-Split: Dark Mode Rules MUST Be In Both Files

**Critical**: When adding dark mode overrides, check BOTH `styles.css` AND `styles-index.css`.
Example bug: `[data-theme="dark"] .news-ticker-container` was only in `styles.css`, not `styles-index.css`.
Result: In dark mode, ticker container stayed white while text turned white = invisible text.

**Rule**: After any dark mode CSS addition, grep both files:
```bash
grep "news-ticker\|ticker-item" styles-index.css styles.css
```

### Ticker Visibility Bug Root Cause

In dark mode:
- Container background should be `rgba(10,14,30,0.92)` (dark navy)
- Text color should be `#e2e8f0` (light)
- If container override is missing from styles-index.css → white bg + white text = invisible

Fix: Added `[data-theme="dark"] .news-ticker-container` to styles-index.css at line ~5333.

### Card Hover: No Transform, Only Border + Shadow

All card hover states must use ONLY `border-color` and `box-shadow` changes. Zero `transform`.
Reason: `transform: translateY()` or `scale()` on cards causes micro-movement while scrolling.
The global override at end of styles.css enforces this — do not remove.

### bento-exp-card Redesign Pattern (Claude-inspired) — WITHDRAWN (§A16, §A29)

New pattern for experience cards:
- Grid: `repeat(6,1fr)` with `nth-child(-n+3): span 2` and `nth-child(n+4): span 3`
- Per-card accent color via `--bexp-accent` CSS custom property on the element
- Skill list: `.bexp-skills > .bexp-skill > .bexp-dot + text`
- Dot color matches company accent color (blue/green/amber/orange/purple)
- Hover glow via `::before` pseudo-element with `filter: blur(24px)`

### auth.js — datahallAI and DC Conventional Access

- `isRootOnlyHref()` only blocks `/dcmoc` paths — NOT datahallAI.html or dc-conventional.html
- Both pages do page-level gating themselves (via `ia(s)` checking root OR pro role)
- Demo account (role: 'pro') CAN access these pages
- The gate message must say "root or pro" not "root only"

---

## Lessons Learned — 2026-04-03 (Index Visual Bug Fixes)

### Navbar Scrolled State Needs Dark Mode Variant
`.navbar.scrolled` hardcodes `rgba(255,255,255,0.9)` which turns white in dark mode on scroll.
**Fix**: Always add a `[data-theme="dark"] .navbar.scrolled` override with a dark background.
Standard pattern:
```css
[data-theme="dark"] .navbar.scrolled {
    background: rgba(15, 15, 26, 0.95);
    border-bottom-color: rgba(74, 144, 184, 0.15);
    box-shadow: 0 8px 32px rgba(0, 0, 0, 0.4);
}
```

### Cookie Banner: Use Class-Only Pattern, Not Inline + Class
Mixing `style="display:none"` with a CSS `.hidden { transform: translateY(100%) }` class causes animation glitches — the element is invisible AND out-of-view. The JS removes `display:none` but the hidden class keeps it off-screen.
**Fix**: Use ONLY the `.hidden` class. No inline `display:none`. The class controls both visibility and animation.
```html
<!-- WRONG -->
<div class="cookie-banner hidden" style="display:none">

<!-- CORRECT -->
<div class="cookie-banner hidden">
```

### Contact Section Dark Mode — Explicit Overrides Required
Contact section `color: var(--gray-600)` = `#6c757d` on light, `#a8b2c3` on dark — borderline contrast.
Always add explicit dark mode rules for contact text and links:
```css
[data-theme="dark"] .contact-text h3 { color: #e2e8f0; }
[data-theme="dark"] .contact-text p { color: #94a3b8; }
[data-theme="dark"] .contact-text p a { color: #38bdf8; }
```

### Minified CSS Must Be Rebuilt After Every Source Change
After any fix to `styles.css` or `styles-index.css`:
```bash
cleancss styles-index.css -o styles-index.min.css
cleancss styles.css -o styles.min.css
```
The minified files are what the browser actually loads. If not rebuilt, fixes appear in dev but not production.

### CSS Code-Split Checklist (After Any styles.css Change)
1. [ ] Check if fix also needed in `styles-index.css`
2. [ ] Grep both files: `grep "rule-name" styles.css styles-index.css`
3. [ ] Rebuild: `cleancss styles-index.css -o styles-index.min.css && cleancss styles.css -o styles.min.css`
4. [ ] Visually verify both light AND dark themes
5. [ ] Commit both `.css` and `.min.css` files together

---

## SLD Inline-SVG Animation Pattern

> **Added**: 2026-04-29 (datacenter-solutions.html Java-Bali PLN monitor)

Reusable pattern for power-grid single-line diagrams with animated flow visualization.

### SVG Structure

```html
<svg viewBox="0 0 1000 380" class="pln-sld" style="width:100%; max-width:1000px;">
    <!-- Background/frame -->
    <rect x="10" y="10" width="980" height="360" fill="none" stroke="#e5e7eb" stroke-width="1" rx="8"/>
    
    <!-- Transmission lines (500 kV primary, 150 kV secondary, 275 kV submarine) -->
    <path class="pln-line pln-500kv" d="M 50 190 L 500 190" stroke="#3b82f6" stroke-width="2.5"/>
    <path class="pln-line pln-150kv" d="M 50 250 L 500 250" stroke="#f87171" stroke-width="2"/>
    <path class="pln-line pln-275kv-sub" d="M 600 190 Q 650 100 750 190" stroke="#a78bfa" stroke-width="2" fill="none"/>
    
    <!-- Substations: filled circle + kV label -->
    <circle class="pln-substation" cx="150" cy="190" r="5" fill="#3b82f6"/>
    <text x="150" y="220" text-anchor="middle" font-size="11" fill="#475569">Bekasi 500</text>
    
    <!-- Generator plants: circle + "G" + plant icon overlay -->
    <circle class="pln-generator" cx="800" cy="190" r="7" fill="#10b981"/>
    <text x="800" y="195" text-anchor="middle" font-size="10" fill="white" font-weight="bold">G</text>
    <text x="800" y="220" text-anchor="middle" font-size="11" fill="#475569">Paiton 4.7 GW</text>
    
    <!-- Transformer pictogram (if needed): two circles, side-by-side -->
    <circle cx="450" cy="190" r="4" fill="none" stroke="#6b7280" stroke-width="1.5"/>
    <circle cx="460" cy="190" r="4" fill="none" stroke="#6b7280" stroke-width="1.5"/>
</svg>
```

### CSS Animation

```css
/* Dash-flow laser effect on transmission lines */
@keyframes pln-flow {
    from { stroke-dashoffset: 0; }
    to { stroke-dashoffset: -22; }  /* Must match (14 + 8) dash + gap sum */
}

.pln-line {
    stroke-dasharray: 14 8;  /* 14px dash, 8px gap */
    animation: pln-flow 60s linear infinite;
}

/* Optional: reduce motion override */
@media (prefers-reduced-motion: reduce) {
    .pln-line {
        animation: none;
        stroke-dasharray: none;
    }
}

/* Light/dark mode consistency */
[data-theme="dark"] .pln-line {
    stroke-opacity: 0.85;
}
```

### Voltage Color Convention (PLN)

| Voltage Level | Color | Hex | Use Case |
|---|---|---|---|
| 500 kV (primary transmission) | Blue | `#3b82f6` | Long-distance backbone |
| 150 kV (secondary transmission) | Red | `#f87171` | Regional distribution |
| 275 kV (submarine/HVDC) | Violet | `#a78bfa` | Inter-island links |
| 70 kV (distribution) | Amber | `#f59e0b` | Local grids (if needed) |

Adopted from PLN P2B 2016 single-line diagram standard.

### IEC 60617 Symbol Conventions

| Component | Representation | CSS Class |
|---|---|---|
| Substation | Filled circle (5–6px) + kV label below | `.pln-substation` |
| Generator/Plant | Circle + "G" label + plant-type icon overlay | `.pln-generator` |
| Transformer | Two circles side-by-side (if diagram complexity allows) | `.pln-transformer` |
| Transmission line | Stroked path with `stroke-dasharray` animation | `.pln-line` |
| Bus bar (optional) | Horizontal/vertical line with junction dots | `.pln-busbar` |

### Interactivity Pattern

Province/region clickable areas drive a tabbed detail panel (data-driven):

```javascript
const PL_REGIONS = {
    'dki-banten': {
        label: 'DKI Jakarta + Banten',
        demand: '24.5 GW',
        generation: '12.3 GW',
        mix: 'Coal 45%, Gas 35%, Hydro 15%, Renewables 5%'
    },
    'jawa-barat': {
        label: 'Jawa Barat',
        demand: '18.7 GW',
        generation: '16.2 GW',
        mix: 'Coal 60%, Gas 20%, Hydro 15%, Renewables 5%'
    },
    // ...
};

document.querySelectorAll('[data-region]').forEach(el => {
    el.addEventListener('click', e => {
        const regionKey = e.target.dataset.region;
        const data = PLN_REGIONS[regionKey];
        document.getElementById('detail-panel').innerHTML = buildDetailHTML(data);
    });
});
```

HTML structure:
```html
<div id="pln-detail-tabs" class="tabs">
    <button data-region="dki-banten" class="tab-btn active">DKI + Banten</button>
    <button data-region="jawa-barat" class="tab-btn">Jawa Barat</button>
    <button data-region="jawa-tengah-diy" class="tab-btn">Jawa Tengah + DIY</button>
    <button data-region="jawa-timur" class="tab-btn">Jawa Timur</button>
</div>
<div id="detail-panel" class="detail-panel">
    <!-- Populated by JS on tab click -->
</div>
```

### Responsive Behavior

- **Desktop (>1024px)**: SLD 100% width, up to 1000px container width
- **Tablet (768–1024px)**: SLD 95vw, slight label repositioning with `text-anchor: middle`
- **Mobile (<768px)**: SLD stacks above detail tabs; tab buttons wrap to 2 per row; labels font-size reduced to 9px

### Dark Mode Support

All text and strokes inherit from `[data-theme="dark"]` root selector:

```css
[data-theme="dark"] .pln-sld text { fill: #d1d5db; }
[data-theme="dark"] .pln-sld rect { stroke: #4b5563; }
[data-theme="dark"] .pln-line { stroke-opacity: 0.8; }
```

### Reusability

This pattern is reusable for future grid pages covering:
- Sumatra PLN grid atlas
- Kalimantan regional dispatch
- Sulawesi demand patterns
- Maluku-Papua interconnection roadmap

Each subpage simply swaps the SVG viewBox coordinates, line paths, station markers, and `PLN_REGIONS` data object.

### Performance Notes

- Inline SVG renders directly; no external asset HTTP requests
- CSS keyframe animation is GPU-accelerated (no JS RAF)
- Typical SLD SVG: 800–1200 bytes unminified
- Tab interactivity via vanilla JS event delegation (no jQuery or libraries)

---

## Hover-Tooltip Pattern for Dense Data Visualizations

> **Added**: 2026-04-29-v3 (pln-java-grid.html + pln-tooltip.js)

Use this pattern when a visualization (inline SVG or Leaflet map) has 30+ markers/nodes where label crowding would impair readability. Tooltips reveal detailed information on hover without permanently occupying viewport space.

### When to Use

- Grid maps with >30 data points (substations, data centers, network nodes)
- Single-line diagrams with >50 components
- Anywhere label density exceeds ~0.1 labels per 100 pixels² of viewport
- Multi-tier systems where each node carries 4+ data attributes

### Module: `js/pln-tooltip.js`

**Public API**:
```javascript
PLNTooltip.attach(targetElement, tooltipData, opts)
```

**Parameters**:
- `targetElement` — DOM node or selector string (SVG element, Leaflet marker container)
- `tooltipData` — object with keys: `name`, `voltage`, `capacity`, `year`, `operator`, `served_areas`, `notes`, `source`, `osm_id`, `wikidata`, `confidence`
- `opts` — optional: `{ showDelay: 80, hideDelay: 120, position: 'auto', mobile: true }`

**Return**: `{ show(), hide(), destroy() }` controller.

### Rendered Schema

Tooltip DOM structure (shared singleton):

```html
<div class="pln-tooltip" role="tooltip">
    <div class="pln-tooltip-header">
        <div class="pln-tooltip-name">GI Bekasi 150 kV</div>
        <div class="pln-tooltip-badges">
            <span class="pln-tooltip-badge voltage">150 kV</span>
            <span class="pln-tooltip-badge confidence high">High</span>
        </div>
    </div>
    <div class="pln-tooltip-body">
        <div class="pln-tooltip-row">
            <span class="pln-tooltip-label">Capacity</span>
            <span class="pln-tooltip-value">650 MVA</span>
        </div>
        <div class="pln-tooltip-row">
            <span class="pln-tooltip-label">Year</span>
            <span class="pln-tooltip-value">2015</span>
        </div>
        <div class="pln-tooltip-row">
            <span class="pln-tooltip-label">Operator</span>
            <span class="pln-tooltip-value">PLN P2B</span>
        </div>
        <div class="pln-tooltip-row">
            <span class="pln-tooltip-label">Served Areas</span>
            <span class="pln-tooltip-value">Summarecon Bekasi, Harapan Indah, Logos Bekasi</span>
        </div>
        <div class="pln-tooltip-row">
            <span class="pln-tooltip-label">Notes</span>
            <span class="pln-tooltip-value">Central hub for east-Bekasi distribution</span>
        </div>
    </div>
    <div class="pln-tooltip-footer">
        <div class="pln-tooltip-source">Source: OpenStreetMap (osm_id: 4567890)</div>
        <div class="pln-tooltip-links">
            <a href="https://openstreetmap.org/relation/4567890" target="_blank">View on OSM</a>
            <a href="https://wikidata.org/wiki/Q123456" target="_blank">Wikidata</a>
            <a href="https://maps.google.com/?q=..." target="_blank">Google Maps</a>
        </div>
    </div>
</div>
```

### Lifecycle & Behavior

- **Singleton DOM**: One tooltip element shared across entire page. Reused on every attach.
- **Debounced show**: 80ms delay before tooltip appears (prevents flicker on mouse-over).
- **Debounced hide**: 120ms delay before tooltip vanishes (user can move mouse to tooltip to keep it open).
- **Auto-position**: Computed position checks viewport edges; if tooltip would overflow right → flip to left; if bottom → flip to top.
- **Keyboard accessible**: `tabindex="0"` auto-applied to attached element; focus shows tooltip; `Esc` key hides it.
- **Mobile bottom-sheet**: On viewport ≤700px, tooltip renders as pinned bottom-sheet with darkened backdrop; tap outside closes.

### Integration with RZMap

Pass `tooltipData` object per marker:

```javascript
RZMap.addMarker({
    lat: -6.12,
    lng: 107.01,
    voltage: 150,
    label: 'GI Bekasi',
    tooltipData: {
        name: 'GI Bekasi 150 kV',
        voltage: '150 kV',
        capacity: '650 MVA',
        year: 2015,
        operator: 'PLN P2B',
        served_areas: ['Summarecon Bekasi', 'Harapan Indah'],
        notes: 'Central hub',
        source: 'OpenStreetMap',
        osm_id: 4567890,
        confidence: 'high'
    }
});
```

RZMap automatically calls `PLNTooltip.attach()` on marker container if the module is loaded.

### CSS Theming

Tooltip respects `[data-theme="light"]` and `[data-theme="dark"]`:

**Light mode** (default):
- Background: `#ffffff`, shadow: `0 8px 24px rgba(0,0,0,0.12)`
- Text: `#1e293b`, labels: `#64748b`
- Badge: white bg, accent border
- Links: accent color, underline on hover

**Dark mode** (`[data-theme="dark"]`):
- Background: `#1e293b`, shadow: `0 8px 24px rgba(0,0,0,0.4)`
- Text: `#e2e8f0`, labels: `#cbd5e1`
- Badge: dark bg, light border
- Links: light accent, underline on hover

### Performance Characteristics

- **Attach overhead**: O(N) one-time cost; each `.attach()` call registers a hover listener and stores data reference
- **Per-frame work**: Zero; tooltip show/hide managed by debounced callbacks, no RAF-driven animation
- **Memory**: Single DOM element + N event listeners + N data objects; negligible even at 300+ markers
- **Typical page**: <5ms attach + <1ms per show/hide event

---

## Multi-Tier Voltage Layer Toggle Pattern

> **Added**: 2026-04-29-v3 (pln-java-grid.html layers)

Pattern for visualizations with 5+ categorical layers (e.g., power grid voltage tiers: 500/275/150/70/20 kV) where layer visibility toggles must coordinate with both SVG and Leaflet elements.

### Layer Structure

**5 voltage tiers**:
- `v500` — 500 kV primary transmission (typically enabled by default on overview)
- `v275` — 275 kV secondary transmission (enabled on overview, disabled on zoomed pages)
- `v150` — 150 kV tertiary transmission (enabled on overview and region pages)
- `v70` — 70 kV subtransmission (disabled by default on overview; enabled on some province pages)
- `v20` — 20 kV distribution (enabled on province pages for DC feeder visibility)

**Per-fuel plant toggles** (e.g., Coal, Gas, Hydro, Nuclear — optional but recommended):
- Toggles affect only plant node visibility, not transmission lines
- Separate from voltage toggles (user can show all voltages but only coal plants)

**Display master toggles** (all optional):
- `Labels` — show/hide kV labels on nodes and lines
- `Capacity` — show/hide MVA capacity badges
- `kV badges` — show/hide voltage tier badges on each node

### Default Visibility Rules

**Overview pages** (e.g., `pln-java-grid.html`):
- Enabled: v500, v275, v150
- Disabled: v70, v20
- Rationale: high-level transmission topology without visual clutter of distribution

**Province detail pages** (e.g., `pln-java-grid-jabar.html`):
- Enabled: v500, v275, v150, v20
- Disabled: v70
- Rationale: show DC feeders (20 kV) for local awareness, skip 70 kV as intermediate

### Implementation: Toggle Handler

HTML structure:

```html
<div class="layer-controls">
    <div class="toggle-group">
        <label>Transmission Tiers</label>
        <label class="toggle-label">
            <input type="checkbox" class="voltage-toggle" value="v500" checked>
            <span>500 kV</span>
        </label>
        <label class="toggle-label">
            <input type="checkbox" class="voltage-toggle" value="v275" checked>
            <span>275 kV</span>
        </label>
        <label class="toggle-label">
            <input type="checkbox" class="voltage-toggle" value="v150" checked>
            <span>150 kV</span>
        </label>
        <label class="toggle-label">
            <input type="checkbox" class="voltage-toggle" value="v70">
            <span>70 kV</span>
        </label>
        <label class="toggle-label">
            <input type="checkbox" class="voltage-toggle" value="v20">
            <span>20 kV</span>
        </label>
    </div>

    <div class="toggle-group">
        <label>Plant Types</label>
        <label class="toggle-label">
            <input type="checkbox" class="fuel-toggle" value="coal" checked>
            <span>Coal</span>
        </label>
        <!-- More fuel types... -->
    </div>

    <div class="toggle-group">
        <label>Display Options</label>
        <label class="toggle-label">
            <input type="checkbox" class="display-toggle" value="labels" checked>
            <span>Labels</span>
        </label>
        <label class="toggle-label">
            <input type="checkbox" class="display-toggle" value="capacity" checked>
            <span>Capacity</span>
        </label>
        <label class="toggle-label">
            <input type="checkbox" class="display-toggle" value="kv-badge" checked>
            <span>kV Badges</span>
        </label>
    </div>
</div>
```

JavaScript toggle handler:

```javascript
document.querySelectorAll('.voltage-toggle').forEach(chk => {
    chk.addEventListener('change', e => {
        const voltage = e.target.value;  // 'v500', 'v150', etc.
        const isChecked = e.target.checked;
        
        // SVG: add/remove hide class
        const svgRoot = document.querySelector('.svg-root');
        const hideClass = `hide-${voltage}`;
        if (isChecked) {
            svgRoot.classList.remove(hideClass);
        } else {
            svgRoot.classList.add(hideClass);
        }
        
        // Leaflet: show/hide markers and polylines
        if (window.RZMap) {
            const markerClass = `rzm-node-${voltage}`;
            const lineClass = `rzm-line-${voltage}`;
            document.querySelectorAll(`.${markerClass}`).forEach(el => {
                RZMap.setMarkerVisible(el.dataset.markerId, isChecked);
            });
            document.querySelectorAll(`.${lineClass}`).forEach(el => {
                RZMap.setLineVisible(el.dataset.lineId, isChecked);
            });
        }
    });
});
```

### CSS Implementation

For SVG elements, use CSS classes to hide nodes and edges:

```css
/* SVG hide classes — add to svg.svg-root when unchecked */
.svg-root.hide-v500 .node-v500,
.svg-root.hide-v500 .line-v500 {
    display: none;
}

.svg-root.hide-v275 .node-v275,
.svg-root.hide-v275 .line-v275 {
    display: none;
}

.svg-root.hide-v150 .node-v150,
.svg-root.hide-v150 .line-v150 {
    display: none;
}

.svg-root.hide-v70 .node-v70,
.svg-root.hide-v70 .line-v70 {
    display: none;
}

.svg-root.hide-v20 .node-v20,
.svg-root.hide-v20 .line-v20 {
    display: none;
}

/* Edge visibility: show only if both endpoints visible */
.svg-root.hide-v500 .edge-v500-to-v150,
.svg-root.hide-v150 .edge-v500-to-v150 {
    display: none;
}
```

Apply voltage classes to SVG elements:

```html
<circle class="node node-v150" cx="150" cy="190" r="5"/>
<path class="line line-v150" d="M 50 250 L 500 250"/>
<path class="edge edge-v500-to-v150" d="M 400 190 L 400 250"/>
```

### Edge Visibility Coordination

An edge (transmission line connecting two nodes at different voltages) should only be visible if BOTH endpoint voltages are enabled. Handle this in the toggle handler:

```javascript
function updateEdgeVisibility() {
    const svgRoot = document.querySelector('.svg-root');
    const visibleVoltages = Array.from(
        document.querySelectorAll('.voltage-toggle:checked')
    ).map(el => el.value);  // ['v500', 'v150', ...]
    
    document.querySelectorAll('.edge').forEach(edge => {
        const classes = Array.from(edge.classList);
        const voltages = classes
            .filter(c => c.startsWith('edge-'))
            .map(c => c.replace('edge-', '').split('-to-'))
            .flat();
        
        const bothVisible = voltages.every(v => visibleVoltages.includes(v));
        edge.style.display = bothVisible ? 'initial' : 'none';
    });
}
```

### Leaflet Integration

For `RZMap.setMarkerVisible(markerId, visible)` and `RZMap.setLineVisible(lineId, visible)`:

```javascript
RZMap.setMarkerVisible = function(markerId, visible) {
    const marker = this._markers[markerId];
    if (marker) {
        marker.setOpacity(visible ? 1 : 0);
        marker.setInteractive(visible);  // Prevent hover on hidden markers
    }
};

RZMap.setLineVisible = function(lineId, visible) {
    const line = this._lines[lineId];
    if (line) {
        line.setStyle({ opacity: visible ? 1 : 0.2 });
        line.setInteractive(visible);
    }
};
```

### Lessons Learned

- **Checkbox checked state must sync with visual state** — after toggling, verify CSS class and marker opacity match checkbox
- **Mobile: render as collapsible sidebar or bottom sheet** — don't let controls waste 30% of mobile viewport
- **Search index integration** — allow "Show only coal plants" + "Show only 150 kV" searches in unified control
- **Performance at 300+ nodes** — use event delegation; don't attach listeners to each node. Use CSS classes for bulk updates

---

## Plan v12 patterns — 2026-05-09 — WITHDRAWN 2026-10-15…17 (Pixel Rise cue as decoration, radial washes, pastel bento; kept as history)

### Pixel Rise scroll cue (replaces the static SCROLL TO EXPLORE pattern)

Soft bouncing chevron + uppercase letterspaced caption. Use on landing pages instead of `.scroll-indicator`.

```html
<a href="#firstSection" class="scroll-explore-pixel" aria-label="Scroll to explore">
  <span class="scroll-explore-caption">Scroll to explore more</span>
  <span class="scroll-explore-arrow" aria-hidden="true">
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
  </span>
</a>
```

CSS lives in `styles.css` under `.scroll-explore-pixel`. Honours `prefers-reduced-motion`.

### Floating share-button column (5 canonical platforms)

Use `.share-buttons` + `.share-btn.{linkedin,twitter,whatsapp,instagram,facebook}` ONLY. Never invent per-page colour variants.
- LinkedIn `#0A66C2`, X (twitter) `#000000`, WhatsApp `#25D366`, Instagram gradient `#F77737 → #E4405F → #C13584`, Facebook `#1877F2`.
- Mount as `<aside class="share-buttons visible" id="...">` near `</body>`.
- Mobile rule already in styles.css collapses to bottom bar.

### Scroll-aware navbar Contact link + transparent → blur navbar

- Transparent at top, frosted-glass `backdrop-filter: saturate(180%) blur(14px)` past 80 px scroll.
- Contact link `.nav-link[href="#contact"]` hidden at top, fades in past 480 px scroll on landing pages.
- IIFE pattern (RAF-throttled) — see `index.html` end-of-body inline `<script>` for the canonical version.

### Hero — clean ambient (no grid noise)

`.hero-background::before` carries ONLY soft radial washes (gold + mint, opacity ≤0.06). Never apply repeating dot/grid patterns — they read as "default Claude" noise. `::after` aurora overlays disabled.

### Calm pastel bento card palette — WITHDRAWN (§A15/§A16)

Bento cards in landing-page hero must use the 5-card pastel rotation (border-left 3 px accent + matching bullet dots):
- Card 1: mint `#A7F3D0`
- Card 2: lavender `#C7D2FE`
- Card 3: peach `#FED7AA`
- Card 4: pink `#FBCFE8`
- Card 5: cream `#FDE68A`

Award badges (`.bento-award`) use muted pastel chip (mint bg `#A7F3D0` + dark text `#064e3b`), NOT saturated emerald.

### Site-wide version stamp

Every full HTML page (excluding fragments without `</head>`) must:
1. Load `js/rz-version.js?v=<date>` in `<head>` (use `tools/insert-version-script.py --apply` to roll out site-wide).
2. Have `script.js` in scope (it auto-injects `#rzVersionStamp` on `DOMContentLoaded`).
3. Optional: place `<div id="rzVersionAnchor"></div>` inside the page footer to control where the stamp lands (default is `<body>` end).

Bump version per `standarization/VERSIONING_STANDARD.md` semver scheme. Audit with `tools/audit-version-stamp.py --strict`.

---

### Calc-page dark-mode coverage (Plan v13 mandate, 2026-05-09)

Every calc page MUST have `[data-theme="dark"]` overrides for at least:
- `body` (background + text colour)
- All `.{prefix}-card`, `.{prefix}-input-section`, `.{prefix}-results-card`, `.{prefix}-results-panel`
- All `.{prefix}-input-field`, `.{prefix}-input-label`
- All breakdown tables: `.breakdown-table`, including `th`, `td`, hover states
- All chart card wrappers (`.chart-card`, `.cx-chart-box`, etc.)
- Tooltip + dropdown colours (`.nav-user-dropdown`, `.nav-dd-header`, `.nav-dd-email`)
- Mode-bar / tab-bar backgrounds (`.cf-tab-bar`, `.roi-mode-bar`, `.pue-mode-bar`, etc.)
- Cookie banner + disclaimer overrides

Reference: `tco-calculator.html` (49+ dark-mode rules, canonical pattern).

Pages that have NO built-in theme toggle must add:
1. Inline theme-init `<script>` after `rz-version.js`. **Default theme is
   DAY/light (v1.19.1, 2026-05-17 — supersedes the 2026-04-04 dark-default
   decision, per explicit user instruction "default day mode jangan dark
   mode").** First visit, with no saved preference, MUST render light:
   use `localStorage.getItem('theme')||'light'` (or the page's key, e.g.
   `rz_theme`) — **never** `||'dark'` and **never** follow
   `prefers-color-scheme` as the default. Only the user's explicit toggle
   (persisted to localStorage) may select dark.
2. A `.nav-theme-btn` button in the navbar calling `toggleCalcTheme()`
3. A `toggleCalcTheme()` JS function in the main script block

### Accessibility skip-link (canonical, v1.19.1)

Every page carries `<a class="skip-link" href="#main-content">Skip to main
content</a>` right after `<body>`, and its target element must have a single
valid `id="main-content"`. The sr-only-until-focus CSS lives in
`styles.css`/`styles-index.css`; pages that load **neither** global
stylesheet MUST carry the canonical rule locally via
`tools/inject-skiplink-style.py` (idempotent `<style id="rz-skiplink-v1">`,
byte-identical to `styles.css`). Never ship a page-specific skip-link
variant — one canonical pattern site-wide.

Pre-merge checklist for new calc pages:
1. Toggle dark mode in browser
2. Visually verify NO white-on-white text
3. Visually verify NO unstyled card backgrounds
4. Confirm chart legibility
5. `grep -c '\[data-theme="dark"\]' new-calc.html` should be ≥30


---

### Calc-page stabilization checklist (mandate 2026-05-13, v1.17.2)

Every calculator page MUST pass these checks before release. This pattern was codified after the site-wide v1.8.0 mobile-responsive tool injection broke 3+ calc pages by embedding raw multi-line CSS into JS string literals inside PDF export functions.

#### 1. Window-expose every inline handler function

All functions referenced in `onclick=`, `oninput=`, `onchange=`, `onkeyup=`, `onfocus=`, `onblur=` attributes MUST be explicitly exposed as `window.X = X`.

Even though bare `<script>` block declarations are technically global in non-strict ES5, the explicit `window.X = X` block:
- Satisfies `tools/audit-onclick-handlers.py --strict`
- Protects against future wrapping in IIFEs or module rewrites
- Makes the handler dependency graph explicit

Pattern (add just before `// ═══ INIT ═══` or just before the closing `</script>`):

```js
// v1.17.2 STABILIZATION: expose inline-onclick handlers on window
try {
  window.myFunction   = myFunction;
  window.anotherFn    = anotherFn;
  // ... all functions referenced in inline handlers ...
} catch(e) { if(window.console)console.warn('window export error:',e); }
```

#### 2. PDF export strings must NOT contain raw multi-line CSS

When building `html += '...'` strings for PDF print-windows (`window.open`), never let a site-wide tool inject multi-line CSS into the middle of a JS string literal. The symptom is `Invalid or unexpected token` that kills every function below.

Fix: use template literals (backtick) for the CSS block:
```js
html += `
  /* styles */
  @media ... { ... }
</style></head><body>`;
```

Run `tools/audit-script-tags.py --strict` before every push.

#### 3. Verify auth/premium state on page init

The page MUST read `localStorage.getItem('rz_premium_session')` at DOMContentLoaded and set its local `isPremiumUser` / `cxIsPremium` state variable. Do not rely solely on deferred `auth.js` events for initial state — the page may render before `auth.js` fires its `rz-auth-change` event.

Pattern:
```js
(function checkSession() {
  var session = localStorage.getItem('rz_premium_session');
  if (session) {
    try {
      var data = JSON.parse(session);
      var exp = typeof data.expires === 'string' ? new Date(data.expires).getTime() : data.expires;
      if (exp > Date.now()) { isPremiumUser = true; activatePremiumUI(); return; }
    } catch(e) {}
  }
})();
```

#### 4. Mobile burger and back-link

Every calc page MUST have:
- `<script src="js/rz-mobile-nav.js?v=..." defer></script>` near `</body>` — this auto-injects the `.rz-nav-burger` button
- A back-link to `index.html` in the navbar (class `.nav-back` or `.cx-nav-back` etc.)

Check with: `audit-mobile-responsive.py --strict`

#### 5. Puppeteer probe contract

For each new calc page, create `tools/probe-calc-<key>.mjs` that:
1. Sets premium session in localStorage before page load
2. Enumerates all inline handler attributes and checks `typeof window[fn] === 'function'`
3. Clicks every button and verifies no `ReferenceError` fires
4. Checks mobile viewport (375px) for burger visibility and back-link presence
5. Exits 0 only when `issues: []`

Re-run the probe after EVERY fix and include the JSON SUMMARY in the commit message or PR body.

---

## Module workflow visualization pattern (v1.17.3)

Introduced in `spares-readiness-calculator.html` v1.17.3. Canonical way to express analytical engine alur (flow) so users understand what each module does before interacting with it.

### Three-layer structure (all three required for analytical modules)

#### Layer 1 — Module Summary Card

```html
<div class="module-summary-card">
  <span class="q">Q: [What problem does this module solve — one sentence, max 15 words]</span>
  <div class="a">[Method/model used — one sentence]</div>
  <div class="output">Output: [What the user gets — list key outputs]</div>
  <div class="use-when"><strong>Use when:</strong> [Trigger conditions — 2–4 concrete scenarios]</div>
</div>
```

Placement: FIRST child inside the `.module-pane`, before everything else.

CSS: `.module-summary-card` — amber left border, glass background, `[data-theme="dark"]` override required.

Purpose: answers "should I use this module right now?" before the user has to scan inputs and outputs.

#### Layer 2 — Module Flow Card

```html
<div class="module-flow-card">
  <div class="module-flow-col"><h4>Inputs</h4><ul>...</ul></div>
  <div class="module-flow-arrow">&rarr;</div>
  <div class="module-flow-col"><h4>Computation</h4><ul>...</ul></div>
  <div class="module-flow-arrow">&rarr;</div>
  <div class="module-flow-col"><h4>Outputs</h4><ul>...</ul></div>
  <div class="module-flow-arrow">&rarr;</div>
  <div class="module-flow-col"><h4>Connects To</h4><ul><li><a onclick="switchTab('id')">Mx Name</a></li></ul></div>
</div>
```

Placement: After module-summary-card, before `.ops-intro` or `.module-grid`.

CSS: `.module-flow-card` — 7-column grid (1fr auto 1fr auto 1fr auto 1fr), amber border, JetBrains Mono font for list items. Mobile: stacks to 1 column with 90° rotated arrows.

Rules:
- Inputs list: only include actual input fields present in the module (match IDs in the DOM).
- Computation list: include the key formula or algorithm name (e.g. `CR = Cu ÷ (Cu + Co)`).
- Outputs list: match the result cards/outputs that genX() actually renders.
- Connects-To list: only link to modules that genuinely receive data from or feed data to this one.

#### Layer 3 — Top-of-page Workflow Flowchart

A `<details>` collapsible card at the very top of the main content area (before the One-Glance Dashboard) showing all modules across 4 logical groups:

| Group | Contents |
|---|---|
| ANALYTICAL | M1–M11+ quantitative models |
| OPERATING ENGINE | OE-A through OE-J deterministic generators |
| SUPPLY CHAIN | SC-1 through SC-4 logistics modules |
| REFERENCE | Catalog, analytics, fleet views |

SVG rules:
- `viewBox="0 0 1200 440"`, `min-width: 700px`, responsive via `width: 100%`.
- `font-family: 'JetBrains Mono', ui-monospace, monospace` on all text.
- Tier-1 lines (main flow): class `flow-line-tier1`, stroke `var(--amber)`, `stroke-width: 1.4`.
- Tier-2 lines (cross-connections): class `flow-line-tier2`, `stroke-dasharray: 4 3`, opacity 0.5.
- Group boxes: class `group-box`, fill `rgba(245,158,11,0.04)`.
- Module labels: class `module-label`, `onclick="switchTab('id')"` — must be valid tab IDs from TAB_ORDER.
- `@media (prefers-reduced-motion: reduce)` must suppress any animation on flow lines.
- Add `role="img"` + `aria-label` to the `<svg>` element.

### Anti-patterns to avoid

- Do NOT list inputs that don't exist as actual DOM input elements in the module.
- Do NOT create connections in "Connects To" between modules that have no real data relationship.
- Do NOT use generic placeholder content ("input 1", "output A") — every item must be specific.
- Do NOT make the flow card wider than the module pane (use `max-width: 100%; overflow-x: auto` as fallback).
- Do NOT animate flow lines without honouring `prefers-reduced-motion`.

---

## Sensitivity Surfaces pattern (v1.18.13)

Canvas 2D heatmap for 2D sweep of any two inputs vs a chosen metric.

**When to use**: any calculator module where understanding which of two inputs drives the most output variation is a primary user question. Replaces table-of-tables approaches with a perceptually uniform colour surface.

**Implementation rules**:
- Use Canvas 2D API directly — Chart.js does not support native heatmap; don't add a plugin.
- Colour ramp: viridis 5-stop linear interpolation through canonical control points: `#440154` (0%) `#31688e` (25%) `#35b779` (50%) `#90d743` (75%) `#fde725` (100%). Function signature: `viridisColor(t)` where t in [0,1].
- Canvas element: fixed `width="500" height="400"` with `max-width:100%;display:block;`.
- Padding: PAD_LEFT=58, PAD_TOP=28, PAD_RIGHT=12, PAD_BOT=58 for axis labels.
- Cell labels: 9px JetBrains Mono, dark text when brightness > 0.6, white otherwise.
- Axis labels: current variable value to 2 decimal places; axis name in 10px Inter bold.
- "Most sensitive variable": OAT index — compare max spread of each axis holding the other at mid-index.
- 4 output cards mandatory: Most Sensitive Variable, Range Across Grid, X at Extremum, Y at Extremum.
- All output cards must have `.tip[data-tip]` tooltips per v1.18.2 standard.
- `calcSensitivity()` must be window-exposed.
- Resolution select: 5/7/9 only. Default 7.
- Sweep variables must map to existing DOM input IDs — do not invent new inputs.
- Metric formulas must reuse existing module functions — do not introduce new math.

---

## Projection chart pattern (v1.18.14)

Stacked area chart (Chart.js line type with fill:true) for multi-year spend projections across commodity classes.

**When to use**: any calculator where cumulative or year-by-year spend across multiple categories over a planning horizon is a core output.

**Implementation rules**:
- Chart.js type: `'line'` with `fill: true` and `stack: undefined` (let Chart.js manage stacking via the stacked scale option: `scales.y.stacked: true`).
- Colours: use viridis-adjacent palette array across 8 categories, plus a muted slate (`rgba(100,116,139,0.35)`) for maintenance/overhead overlays.
- Include a `tension: 0.35` on all datasets for smooth curves.
- Tooltip callback: `fmt$(ctx.parsed.y)` — always format currency with the site's `fmt$()` helper.
- Legend: `position: 'bottom'`, `font.size: 9`, `boxWidth: 12` — compact to fit within module card.
- Data table below chart: Year | each commodity | Total | Cumulative. Use `overflow-x: auto` wrapper with `min-width: 900px` table. Font size 0.68rem.
- Compound growth formulas: `base * (1+rate)^Y` — NEVER linear interpolation.
- Commodity mix shares must sum to 1.0 per profile — verify arithmetic before shipping.
- `calcProjection()` must be window-exposed.
- 4 output KPI cards mandatory: Total Spend (Horizon), Year-N Annual Spend, Growth vs Year 0, Largest Commodity Class.
- All output cards must have `.tip[data-tip]` tooltips per v1.18.2 standard.
- Methodology details in `<details class="info-box">` block documenting compounding formulas.

---

## Feature 31: Contact box — grouped methods + availability + copy-to-clipboard (v1.50.0)

`index.html` `.contact-info` (left column of `.contact-content`; the right column is the message form).

**Structure** (top → bottom):
- `.contact-lead` — an availability line (`.contact-avail` with a pulsing `.avail-dot`, green, `availPulse` keyframe; honours `prefers-reduced-motion`) + a primary CTA `.contact-primary-cta` ("Email me", gradient button → `mailto:`).
- One `.contact-group` per category, each with a `.contact-group-label` (uppercase JetBrains-Mono, hairline underline): *Direct contact* (Email + LinkedIn) · *Find me elsewhere* (Discord + Live build/Vercel) · *Based in* (Location).
- Email rows use `.copy-row` (flex) = `<a mailto>` + a `.copy-btn` (`data-copy="<addr>"`, `.copy-tip` label).

**Copy-to-clipboard** — one delegated listener (inline `<script>` before `</body>`), 3-tier fallback:
`navigator.clipboard.writeText` → `document.execCommand('copy')` (works even when the Clipboard API is unavailable) → `selectEmailNear()` selects the visible address so the user can Ctrl+C. Success → `.copied` + "Copied!"; final tier → "Press Ctrl+C". Verify the execCommand tier by forcing `navigator.clipboard=undefined` in a headless probe (real clipboard write needs a trusted gesture + secure context and is unreliable headless).

**CSS** lives in `styles-index.css` (index-only) with full `[data-theme="dark"]` overrides; re-minify `styles-index.min.css` + bump the `?v=` cache-bust on edit.

**Caveat**: the availability copy ("Open to … work — usually replies within a day or two") is an owner-facing public claim — confirm wording with the owner; don't invent commitments.

## Lessons Learned — 2026-06-27 (Index card hover: wobble + blink)

See memory `feedback_index_hover_blink_rootcause.md`. Two index-only bugs (styles-index.css + script.js):

1. **Excessive hover wobble** = a springy easing on the company-logo hover, `cubic-bezier(0.34, 1.56, 0.64, 1)` (Y=1.56 overshoots → bounce), declared twice. → `scale(1.02)` + `cubic-bezier(0.4, 0, 0.2, 1)` (no overshoot) = subtle micro-movement.

2. **Card "blinks/disappears" on hover** = the global `.<card>:hover { animation: none !important }` rule toggled the entrance keyframes (`swingIn` on `.oe-card`, `bentoRise` on `.bento-card`) that stay bound to the cards, so every mouse-LEAVE re-applied the entrance and **replayed it from opacity:0**. Multiple reveal observers (`cascadeIO`, inline IOs) also kept re-adding `.visible`. **Fixing one observer or only the card transform does NOT fix it** (why a prior attempt failed). The fix needs all three: (a) `observer.unobserve` after first reveal; (b) an **observer-independent, init-time** `animationend` freeze — `querySelectorAll('.bento-row .bento-card, .oe-card')` → on each card's own `animationend` (guard `ev.target !== card` against child bubbling) set inline `animation:none` (beats the non-`!important` `.visible` rule, so it can never replay); (c) remove `animation:none` from the global `:hover` rule (keep `transform:none`).

**Verification discipline** (owner: "test the hover, don't just claim"): instrument an `animationstart` listener on the cards, **reveal in place → wait for freeze → hover/leave without scrolling**, assert 0 `animationstart`. Pitfall: `scrollIntoView` triggers a legit first-reveal that pollutes the count.


## Command palette / site search (v1.50.23)

Shared module **`js/rz-command-palette.js`** is the standard search+command implementation.
- Self-contained: injects the `.search-overlay/.search-modal/.search-preview` markup if the page lacks it
  (styles = the `.search-*` selectors, present in BOTH `styles.css` and `styles-index.css`).
- Bindings: `#navSearchBtn` click, **Ctrl/Cmd+K**, **"/"** (outside inputs), Esc, ArrowUp/Down + Enter.
- Fuse.js (lazy CDN pin `fuse.js@7.0.0`) over `search-index.json`; recents (localStorage `rz-search-recent`),
  category chips, match highlighting, hover preview.
- **Commands group**: theme toggle + quick navigation (Home / All articles / DC Solutions / Glossary / Insights),
  shown when the query is empty and substring-matched while typing.
- Guard: `window.__rzPalette` — pages still carrying a working inline Fuse copy must NOT load this file
  (double Ctrl+K handlers cancel each other). New pages: include the shared module, do NOT copy the inline script.
- Rollout state: **COMPLETE (v1.50.27)** — the shared module is the ONLY search implementation site-wide
  (40 pages). All 29 former inline Fuse copies ("Feature 21: Global Search" blocks) were removed in v1.50.27.
  New pages: just include `js/rz-command-palette.js` (defer); never re-add an inline copy.


## Feature 32: RZExplain — sitewide explanation tooltips (v1.59.0)

ONE engine (`js/rz-explain.js`) + ONE generated knowledge DB (`js/rz-explain-db.js`, 481 entries:
354 glossary + 140+ curated) explain every parameter/menu/tab on hover/focus/tap. Nested terms:
aliases inside a tooltip body (e.g. "DSCR") are themselves hoverable with a breadcrumb back.
Adoption: `data-explain="key"` explicit, `data-explain-scan` container auto-wiring, or
`RZExplain.scanText()` for prose (articles — first occurrence per term). Full contract:
`standarization/EXPLAIN_ENGINE_STANDARD.md`; migration map: `EXPLAIN_ROLLOUT.md`.

**DEPRECATED**: all per-page tooltip families (`.tooltip-trigger`/`.tooltip-content` (removed from
capex v1.59.0), `.tco-tooltip-*`, `.calc-tooltip`, `.mcl-tooltip-*`, +40 others). No new instances —
add content to the DB instead.


## Feature 33: Floating Technical-Manual button — SHARED ENGINE (v1.99.x)

Every calculator/tool page shows ONE consistent floating **"manual"** button (book glyph + label)
at bottom-right, linking to that page's methodology manual `manual/<slug>.html`. It replaces the
ad-hoc inline `.rz-manual-link` pills (present on some calculators, missing on others).

### How it works
Shared self-injecting module **`js/rz-manual-fab.js`** (same pattern as `rz-cookie-consent.js`):
1. Derives the slug from an existing `a[href*="manual/"]` on the page, else a built-in `filename→slug`
   map (covers all calculators incl. `opex-calculator→opex`, `cdu-calculator/cdu-checklist→cdu-hub`).
2. Removes any legacy inline `.rz-manual-link` pill (de-dupe → one entry point).
3. Injects the FAB + its own guarded `<style id="rzManualFabStyle">` — so it renders identically even
   on inline-styled pages that don't load `styles.css` (e.g. `dc-market-tracker.html`).
Guard: `window.__rzManualFab`.

### Adoption
Add ONE tag to a calculator page — nothing else (slug self-derives):
```html
<script src="js/rz-manual-fab.js?v=YYYY-MM-DD" defer></script>
```
Rollout: 16 calculator pages (capex/opex/tco/roi/pue/carbon-footprint/fire-calculator/cx/cdu-calculator/
cdu-checklist/tia-942-checklist/fire-checklist/spares-readiness-calculator/rfs-readiness-workbench/
tier-advisor/dc-market-tracker). Do NOT re-add inline `.rz-manual-link` pills.

### Positioning + multi-FAB z-index coordination
`.rz-manual-fab` is `position:fixed; right:20px; bottom:140px; z-index:600` — **stacked ABOVE** the
scroll-to-top (`bottom:24px`) and night-mode toggle (`bottom:80px`) FABs. Mobile (`≤768px`):
`right:14px; bottom:150px`. Dark-mode override + `prefers-reduced-motion` + `@media print{display:none}`
are all in the injected style. **FAB stacking order (z-index):**

| Layer | z-index | Examples |
|---|---|---|
| page content | (auto) | — |
| **manual FAB** | **600** | `.rz-manual-fab` |
| page FABs / toggles | 200–999 | `.scroll-top-btn` (200), `.dmt-*` (999) |
| expandable FAB menu | 9000 | `.rfs-fab` |
| modals / cookie banner | 9999+ | search modal, cookie banner |

Keep the manual FAB below page toggles/menus/modals so it never overlays an open dialog; it sits at a
distinct vertical offset so it never visually collides with the toggles beneath it.

### Related — sticky-footer guard
Pages whose `<body>` has `min-height:100vh` must use the **sticky-footer flex** layout
(`body{display:flex;flex-direction:column}` + `footer{margin-top:auto}`) so min-height slack goes
ABOVE the footer, never below (prevents an empty scrollable band under the footer when content is short).
Applied to `dc-market-tracker.html` (v1.99.x).


## Feature 35: Portrait frame — `.rz-photo-frame` (v3.9.0, index)

The owner's own photo, on his terms: *"jangan sampai terpotong atau tidak proportional … jangan
sampai pecah utk display laptop atau mobile."* The frames it sits in do not agree on a shape — the
bento hero card takes its height from the bento row (315x431 desktop, 205x399 tablet, 310x224
phone) against a 0.949 portrait, so `object-fit:cover` cut **31% of the height on a phone and 46%
of the width on a tablet**. The rule, CSS-only (no module — `js/rz-hero-fit.js` owns calculator
heroes; this is the same contract inside an existing card):

- `.rz-photo-frame` — `position:relative; overflow:hidden; isolation:isolate`. Inside a bento photo
  card it claims the card (`position:absolute; inset:0`) because the card, not the frame, is what
  the grid sizes.
- `.rz-photo-fill` — the smallest rung of the SAME photo, `object-fit:cover`, `scale(1.18)`,
  `blur(22px)`, `aria-hidden="true"` + empty `alt`. It fills the letterbox; it is never the subject.
- the sharp layer — `object-fit:contain`, `z-index:1`. The WHOLE photo, never stretched.
- **give the frame a shape close to the photo.** Contain in a box far from the source aspect means
  a blurred band taller than the photo. The photo card is `aspect-ratio: 4/5; align-self:start`,
  which holds the band under ~16% at every width instead of 55% on a tablet.
- theme pairs switch on `[data-theme="dark"]`, which `html.rz-rainbow` always carries — rainbow
  needs no rule of its own.
- ladder: AVIF + WebP + JPEG at 320/480/640/960/master, `sizes` on every `<source>`, no rung wider
  than the master. Built by `tools/build-profile-photos.py`; the avatar is the one deliberate crop
  (a face-centred square, because a 40 px circle IS a crop), cut with an OpenCV face box.

Gate: `tools/test-index-profile-photo.mjs` — right face per theme at 4 viewports x
{light, dark, rainbow}, `object-fit:contain` with a blur sibling, rendered aspect within 1% of the
master, the rung the browser actually picked at least as wide as box x dpr, per-rung byte budget,
and width/height attrs that match what loads (no layout shift).

---

## Feature 34: Hero image blur-letterbox — SHARED ENGINE (v1.99.x)

Calculator hero/OG images must never stretch or distort, and must sit in a clean frame the
width of the page's content container. Shared self-injecting module **`js/rz-hero-fit.js`**:
- Targets `img.brief-hero-img` or any `img[data-rz-hero]`; reads the image's `width`/`height`
  attrs for a fixed `aspect-ratio` (no distortion).
- Wraps it in `.rz-hero-fit`: the SHARP image sits `object-fit:contain` (whole image, never
  cropped/stretched) over a full-bleed **blurred copy** of the same image (`filter:blur`) that
  fills the letterbox sides. If the hero img's parent is a lone image wrapper (e.g. an inline
  `max-width:800px` div), the module REPLACES it and re-aligns width (`data-rz-hero-width`,
  default 1400px); otherwise it wraps the img in place (fills the surrounding card).
- Injects its own guarded `<style>` (dark-safe, `prefers-reduced-motion`, print-safe).
Adoption: one `<script src="js/rz-hero-fit.js?v=…" defer>` + mark the hero img. Rolled to the
7 image-hero calculators (opex/capex/roi/carbon-footprint/pue/tier-advisor/tia-942-checklist).
Guard: `tools/audit-hero-images.mjs` (ship-suite) fails any hero-image page missing the module.

## Cockpit navigation (v2.11.0)

Both cockpit hubs — `datahallAI.html` (module tabs) and `dc-conventional.html` (subsystem rail) — adopt
`css/rz-cockpit-nav.css`, the design-system tab-strip pattern: JetBrains Mono, uppercase, 0.06 em,
tier-2 hairline, active = a 2 px signal-amber stripe (underline on the strip, left rail on the vertical
rail, underline again below 900 px). No filled active pill, no gradient, no hover slide, no emoji icons —
one thin-line icon set with `aria-hidden`. A page adopts it by adding `rz-cockpit-nav rz-cockpit-nav--strip`
or `rz-cockpit-nav rz-cockpit-nav--rail` to its existing `<nav>`; ids, classes and handlers stay, so the
gates that pin them (`test-datahall-ai-operator-ui.mjs` asserts the AI `.tabs{…}` rule verbatim) are untouched.

## Relation rows (PRD-Q01, v3.141.0)

Generated "Related tools, incidents and terms" rows on journal articles, "NN / Related" on tool pages and `#related` on
incident dossiers, written by `tools/build-relations.py` and `tools/build-incidents.py` from `data/relations.json`
(accepted edges only) between generator-owned marker pairs. A key word (Tool, Incident, Terms, Article) is followed by a
plain link, an optional one-line why, and the words "Root access" for dossier targets. There is no badge, pill, card,
transition or transform; one stylesheet `css/rz-related.css` serves three registers by token fallback. Contract, rules and
gates: `standarization/RELATIONS_STANDARD.md`.

