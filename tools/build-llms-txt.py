#!/usr/bin/env python3
"""
build-llms-txt.py — generate llms.txt and the split llms-full export.
Per https://llmstxt.org spec: Markdown content map for LLM discovery.

Outputs (all idempotent, all compared by --check):
  llms.txt                  content map; links the index below
  llms-full.txt             INDEX (<= 40 KB): one line per part with URL, size, section
  llms/full-<section>.txt   public page bodies, one section per categorize(); a section over
                            400 KB is cut into -1, -2, ... on page boundaries, never mid-page

Page bodies come from build-llms-full.py (extract_page, PRIORITY_FILES), unchanged.

Usage:
  python3 tools/build-llms-txt.py [--apply | --check | --dry-run]
"""

import argparse
import importlib.util
import re
from pathlib import Path
import sys

from crawler_llms import extract_meta, markdown_label, publication_pages

SITE = "https://resistancezero.com"
PART_DIR = "llms"
MAX_PART_BYTES = 400_000   # below 400 KiB too, so "400 KB" holds under either reading
MAX_INDEX_BYTES = 40_000

# Hardcoded category map: filename -> category
CATEGORY_MAP = {
    # About
    "index.html": "About",
    "datacenter-solutions.html": "About",
    # Calculators
    "pue-calculator.html": "Calculators",
    "capex-calculator.html": "Calculators",
    "opex-calculator.html": "Calculators",
    "roi-calculator.html": "Calculators",
    "tco-calculator.html": "Calculators",
    "cx-calculator.html": "Calculators",
    "carbon-footprint.html": "Calculators",
    # Tools + Monitors
    "dc-market-tracker.html": "Tools",
    "pln-java-grid.html": "Tools",
    "pln-java-grid-jabar.html": "Tools",
    "pln-java-grid-jakarta-banten.html": "Tools",
    "pln-java-grid-jateng.html": "Tools",
    "pln-java-grid-jatim.html": "Tools",
    "pln-java-grid-historical.html": "Tools",
    "tia-942-checklist.html": "Tools",
    "tier-advisor.html": "Tools",
    "ltc-uptime-tier-alignment.html": "Tools",
    "ltc-ansi-tia-topology-readiness.html": "Tools",
    "ltc-ashrae-thermal-control.html": "Tools",
    "ltc-iso-energy-governance.html": "Tools",
    "ltc-nfpa-fire-risk.html": "Tools",
    "ltc-system-modelling-lab.html": "Tools",
    "rfs-readiness-workbench.html": "Tools",
    "standards-ltc-lab.html": "Tools",
    "chiller-plant.html": "Tools",
    "EPMS_Telemetry.html": "Tools",
    # Simulations
    "datahallAI.html": "Simulations",
    "dc-conventional.html": "Simulations",
    "datahall.html": "Simulations",
    # Comparison guides
    "compare-air-vs-liquid-cooling.html": "Comparisons",
    "compare-ashrae-vs-uptime.html": "Comparisons",
    "compare-diesel-vs-gas-generator.html": "Comparisons",
    "compare-fm200-vs-novec.html": "Comparisons",
    "compare-n1-vs-2n.html": "Comparisons",
    "compare-pue-vs-dcie.html": "Comparisons",
    "compare-raised-floor-vs-slab.html": "Comparisons",
    "compare-tier-3-vs-tier-4.html": "Comparisons",
    "compare-ups-online-vs-offline.html": "Comparisons",
    "compare-wet-vs-preaction.html": "Comparisons",
    # Insight series
    "future-forward.html": "Insight Series",
    "future-forward-1.html": "Insight Series",
    "FF-1.html": "Insight Series",
    "FF-2.html": "Insight Series",
    "FF-3.html": "Insight Series",
    "geopolitics.html": "Insight Series",
    "geopolitics-1.html": "Insight Series",
    "geopolitics-2.html": "Insight Series",
    "geopolitics-3.html": "Insight Series",
    # Reports + Infographics
    "asean-dc-report-2026.html": "Reports",
    "infographic-dc-cost-breakdown.html": "Reports",
    "infographic-dc-sustainability.html": "Reports",
    "infographic-pue-global.html": "Reports",
    # Hub pages
    "articles.html": "Hubs",
    "glossary.html": "Hubs",
    "insights.html": "Hubs",
    # Pillar pages
    "pillar-cooling.html": "Pillar Pages",
    "pillar-fire-safety.html": "Pillar Pages",
    "pillar-power.html": "Pillar Pages",
    "pillar-sustainability.html": "Pillar Pages",
    "ict.html": "Pillar Pages",
    "fire-system.html": "Pillar Pages",
    "fuel-system.html": "Pillar Pages",
    "water-system.html": "Pillar Pages",
    # Legal
    "privacy.html": "Legal",
    "terms.html": "Legal",
    # Misc
    "achievements.html": "About",
    "dashboard.html": "Tools",
}


def categorize(fname):
    directory = Path(fname).parts[0]
    nested = {"manual": "Technical Manuals", "prd": "Product Requirements",
              "network": "Network Guides", "id": "Bahasa Indonesia", "dc-market": "Reports",
              "cx-handbook": "Commissioning Field Manual"}
    if directory in nested:
        return nested[directory]
    if fname in CATEGORY_MAP:
        return CATEGORY_MAP[fname]
    if re.match(r'^article-\d+\.html$', fname):
        return "Technical Articles"
    return "Other"


def build_content(root, inventory=None):
    files = []
    for page in publication_pages(root, inventory):
        title, desc = extract_meta(Path(root) / page["path"])
        files.append((categorize(page["path"]), page["path"], markdown_label(title),
                      desc, page["loc"]))

    # Group by category
    categories = {}
    for cat, fname, title, desc, url in files:
        categories.setdefault(cat, []).append((fname, title, desc, url))

    # Sort articles numerically
    def sort_articles(items):
        def key(item):
            m = re.search(r'(\d+)', item[0])
            return int(m.group(1)) if m else 0
        return sorted(items, key=key)

    # Build output
    lines = [
        "# resistancezero.com",
        "",
        "> Mission-critical data center engineering — calculators, technical articles, grid monitors,",
        "> and operator-grade simulations by Bagus Dwi Permana. 12+ years experience in hyperscale",
        "> DC operations, electrical infrastructure, and industrial automation.",
        "> CDFOM + Ahli K3 Listrik certified.",
        "Links describe indexable pages, not access grants. Access-controlled bodies are omitted from llms-full.txt.",
        f"Full content: [{SITE}/llms-full.txt]({SITE}/llms-full.txt) is an index of per-section parts (each at most 400 KB).",
        "",
    ]

    CATEGORY_ORDER = [
        "About", "Calculators", "Product Requirements", "Technical Manuals", "Commissioning Field Manual", "Technical Articles", "Comparisons",
        "Tools", "Simulations", "Insight Series", "Reports", "Network Guides", "Bahasa Indonesia",
        "Pillar Pages", "Hubs", "Legal", "Other",
    ]

    SECTION_NOTES = {
        "About": "Profile and background",
        "Calculators": "Decision support tools — free, no signup required",
        "Technical Manuals": "Per-calculator methodology — inputs, formulas, constants, worked examples, references",
        "Product Requirements": "Deterministic cockpit scope, telemetry provenance, functional requirements, and acceptance evidence",
        "Commissioning Field Manual": "Data centre commissioning field manual R01 — process, administration, electrical, mechanical, controls, IST, issues, glossary",
        "Technical Articles": "Deep-dive engineering articles (Operations Journal series)",
        "Comparisons": "Side-by-side infrastructure technology analysis",
        "Tools": "Interactive monitors, checklists, and labs",
        "Simulations": "Operator-grade BMS + infrastructure dashboards",
        "Insight Series": "Long-form research series on AI, platforms, geopolitics",
        "Reports": "Market reports and infographics",
        "Pillar Pages": "Infrastructure domain deep-dives",
        "Hubs": "Content index pages",
        "Legal": "Privacy policy and terms",
    }

    for cat in CATEGORY_ORDER:
        items = categories.get(cat)
        if not items:
            continue
        note = SECTION_NOTES.get(cat, "")
        heading = f"## {cat}"
        if note:
            heading += f" ({note})"
        lines.append(heading)
        lines.append("")

        sorted_items = sort_articles(items) if cat == "Technical Articles" else sorted(items, key=lambda x: x[0])
        for fname, title, desc, url in sorted_items:
            if desc:
                # Truncate desc to ~120 chars
                if len(desc) > 120:
                    desc = desc[:117] + "..."
                lines.append(f"- [{title}]({url}): {desc}")
            else:
                lines.append(f"- [{title}]({url})")

        lines.append("")

    return "\n".join(lines)


def _load_full_builder(root):
    """Reuse build-llms-full.py's page extractor and ordering without copying them."""
    path = Path(root) / "tools" / "build-llms-full.py"
    spec = importlib.util.spec_from_file_location("build_llms_full", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _section_slug(category):
    return re.sub(r"[^a-z0-9]+", "-", category.lower()).strip("-")


def _pack(sections):
    """Greedy pack of (path, text) into chunks of at most MAX_PART_BYTES, on page boundaries."""
    chunks, current, size = [], [], 0
    for path, text in sections:
        n = len(text.encode("utf-8"))
        if n > MAX_PART_BYTES:
            raise ValueError(f"{path} alone is {n:,} bytes, over the {MAX_PART_BYTES:,}-byte part limit")
        if current and size + n > MAX_PART_BYTES:
            chunks.append(current)
            current, size = [], 0
        current.append((path, text))
        size += n
    if current:
        chunks.append(current)
    return chunks


def build_full_parts(root, inventory=None):
    """Return {relative path: text} for llms-full.txt (index) and every llms/full-*.txt part."""
    root = Path(root)
    full = _load_full_builder(root)
    if (root / "llms-archive.txt").exists():
        raise ValueError("Existing llms-archive.txt requires an explicit privacy review; not overwritten or deleted")
    pages = publication_pages(root, inventory)
    priority = {path: position for position, path in enumerate(full.PRIORITY_FILES)}
    ordered = sorted(pages, key=lambda page: (priority.get(page["path"], len(priority)), page["path"]))

    by_category = {}
    for page in ordered:
        text = full.extract_page(root / page["path"], page)
        by_category.setdefault(categorize(page["path"]), []).append((page["path"], text))

    known = ["About", "Calculators", "Product Requirements", "Technical Manuals",
             "Commissioning Field Manual", "Technical Articles", "Comparisons", "Tools",
             "Simulations", "Insight Series", "Reports", "Network Guides",
             "Bahasa Indonesia", "Pillar Pages", "Hubs", "Legal", "Other"]
    order = [c for c in known if c in by_category] + sorted(c for c in by_category if c not in known)

    files, rows = {}, []
    for category in order:
        chunks = _pack(by_category[category])
        slug = _section_slug(category)
        for number, chunk in enumerate(chunks, start=1):
            name = f"full-{slug}.txt" if len(chunks) == 1 else f"full-{slug}-{number}.txt"
            label = category if len(chunks) == 1 else f"{category}, part {number} of {len(chunks)}"
            header = (
                f"# resistancezero.com \u2014 Public Content Export: {label}\n"
                "# Generated by tools/build-llms-txt.py\n"
                f"# Index of all parts: {SITE}/llms-full.txt\n"
                "# Format: Markdown sections delimited by === / # Title \u2014 URL headers\n"
                "# Access-controlled pages have metadata-only sections; this is not an access bypass.\n\n"
            )
            body = header + "".join(text for _, text in chunk)
            relative = f"{PART_DIR}/{name}"
            if len(body.encode("utf-8")) > MAX_PART_BYTES:
                raise ValueError(f"{relative} is over {MAX_PART_BYTES:,} bytes")
            files[relative] = body
            rows.append((f"{SITE}/{relative}", len(body.encode("utf-8")), label, len(chunk)))

    lines = [
        "# resistancezero.com \u2014 Public Content Export (index)",
        "# Generated by tools/build-llms-txt.py",
        "# The full export is split into parts so each fits an answer engine's context.",
        "# Each part holds whole pages: Markdown sections delimited by === / # Title \u2014 URL headers.",
        "# Access-controlled pages have metadata-only sections; this is not an access bypass.",
        f"# Content map: {SITE}/llms.txt",
        "",
        "## Parts (URL | size in bytes | section | pages)",
        "",
    ]
    for url, size, label, count in rows:
        lines.append(f"- {url} | {size} | {label} | {count} pages")
    index = "\n".join(lines) + "\n"
    if len(index.encode("utf-8")) > MAX_INDEX_BYTES:
        raise ValueError(f"llms-full.txt index is over {MAX_INDEX_BYTES:,} bytes")
    files["llms-full.txt"] = index
    return files


def build_outputs(root):
    outputs = {"llms.txt": build_content(root)}
    outputs.update(build_full_parts(root))
    return outputs


def _stale_parts(root, outputs):
    directory = Path(root) / PART_DIR
    if not directory.is_dir():
        return []
    return sorted(f"{PART_DIR}/{p.name}" for p in directory.glob("full-*.txt")
                  if f"{PART_DIR}/{p.name}" not in outputs)


def main():
    parser = argparse.ArgumentParser(description="Generate llms.txt, the llms-full.txt index and llms/full-*.txt parts")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--apply", action="store_true", help="Write output (also the default)")
    mode.add_argument("--check", action="store_true", help="Fail if any output differs; do not write")
    mode.add_argument("--dry-run", action="store_true", help="Print the index without writing")
    args = parser.parse_args()
    root = Path(__file__).resolve().parent.parent
    try:
        outputs = build_outputs(root)
        stale = _stale_parts(root, outputs)
        if args.check:
            bad = []
            for relative, content in sorted(outputs.items()):
                target = root / relative
                if not target.is_file() or target.read_text(encoding="utf-8") != content:
                    bad.append(relative)
            bad += [f"{name} (no longer produced)" for name in stale]
            if bad:
                raise ValueError("stale: " + ", ".join(bad) + "; regenerate with tools/build-llms-txt.py --apply")
            print(f"Current: llms.txt, llms-full.txt and {len(outputs) - 2} parts in {PART_DIR}/")
        elif args.dry_run:
            print(outputs["llms-full.txt"], end="")
        else:
            (root / PART_DIR).mkdir(exist_ok=True)
            for relative, content in outputs.items():
                (root / relative).write_text(content, encoding="utf-8")
                print(f"Written: {relative} ({len(content.encode('utf-8')):,} bytes)")
            for name in stale:
                (root / name).unlink()
                print(f"Removed: {name}")
    except (OSError, ValueError) as error:
        print(f"Crawler export failed: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
