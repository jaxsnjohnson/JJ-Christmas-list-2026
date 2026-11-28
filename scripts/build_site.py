#!/usr/bin/env python3
"""Build a portable HTML catalog with the Python standard library."""

import argparse
import base64
import json
import re
from datetime import date
from html import escape
from pathlib import Path
from string import Template

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets"
DEPARTMENTS = {
    "Movies and television": ("Film & television", "✦"),
    "Dungeons and Dragons and miniature painting": ("Tabletop & miniatures", "⚄"),
    "Magic The Gathering": ("Magic: The Gathering", "♠"),
    "Music on CD": ("Music on CD", "♫"),
    "Tech and AI": ("Tech & AI", "⌘"),
    "Home and practical gifts": ("Home & everyday", "⌂"),
    "Candy and snacks": ("Food & snacks", "✳"),
    "Fragrance": ("Fragrance", "❋"),
    "Doctor Who": ("Doctor Who", "◈"),
}
LINK_LABELS = {
    "product": "Product listing", "component": "Required component",
    "example": "Example", "search": "Retailer search", "reference": "Reference",
}
PRICE_LABELS = {
    "verified": "Reference price", "estimate": "Planning estimate",
    "unselected_variant": "Choice pending",
}
SORT_LABELS = {
    "most-wanted": "Most wanted (4 to 0)",
    "list-order": "JJ’s list order", "price-ascending": "Price, low to high",
    "price-descending": "Price, high to low", "name-ascending": "Name, A to Z",
    "name-descending": "Name, Z to A", "category": "Department",
}


def options(values):
    return "".join(f'<option value="{escape(value)}">{escape(label)}</option>'
                   for value, label in values)


def facet_options(values):
    return options((v, v) for v in sorted(set(values)))


def inline_json(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":")).replace("<", r"\u003c")


def price_text(price):
    if price["usd"] is None:
        return "Version to confirm"
    amount = f'${price["usd"]:,.2f}'
    return f"About {amount}" if price["status"] == "estimate" else amount


def short_date(value):
    day = date.fromisoformat(value)
    return f"{day:%b} {day.day}, {day.year}"


def external_link(link, visible, product, css_class=""):
    action = f"{visible} for {product} (opens in a new tab)"
    return (
        f'<a class="{css_class}" href="{escape(link["url"])}" target="_blank" rel="noreferrer noopener" '
        f'aria-label="{escape(action)}">{escape(visible)} <span aria-hidden="true">↗</span></a>'
    )


def retailer_row(link, product, prices_on, research_on, ask_first=False):
    kind = "Listing for comparison" if ask_first and link["kind"] == "product" else LINK_LABELS[link["kind"]]
    label = " · ".join(part for part in (link["retailer"], link.get("label")) if part)
    amount = f' · ${link["price_usd"]:,.2f}' if link.get("price_usd") is not None else ""
    checked_on = prices_on if link.get("source") == "wishlist" or link.get("price_source") else research_on
    checked = f" · researched {checked_on}" if amount else ""
    evidence = link.get("evidence")
    return (
        '<li class="retailer">'
        f'{external_link(link, label, product)}'
        f'<p class="offer-meta">{escape(kind + amount + checked)}</p>'
        f'{f"<p>{escape(evidence)}</p>" if evidence else ""}</li>'
    )


def listing_status(basis):
    """Summarize explicit availability phrases in the dated reference evidence."""
    if re.search(r"\blow stock\b", basis, re.I):
        return "Low stock at check"
    if re.search(r"\bin stock\b", basis, re.I):
        return "In stock at check"
    if re.search(r"\badd to (?:cart|bag)\b", basis, re.I):
        return "Store showed add to cart"
    return ""


def card(item, index, photos, standalone, prices_on, research_on):
    item_id = item["id"]
    name = item["name"]
    price = item["reference_price"]
    if "checked_on" in price:
        prices_on = short_date(price["checked_on"])
    basis = price.get("basis", "")
    department = DEPARTMENTS.get(item["category"], (item["category"], ""))[0]
    photo = photos[item_id]
    path = f"assets/products/{item_id}.webp"
    src = path
    if standalone:
        encoded = base64.b64encode((ROOT / path).read_bytes()).decode("ascii")
        src = "data:image/webp;base64," + encoded
    mode = "eager" if index < 3 else "lazy"
    alt = escape(photo.get("alt", ""))
    picture = f'<img src="{src}" loading="{mode}" decoding="async" alt="{alt}" width="150" height="162">'
    ask_first = "Version to confirm" in item["tags"]
    preorder = "Preorder" in item["tags"]
    local_shop = next((link for link in item["links"] if link["kind"] == "reference"
                       and link["url"] == "https://locator.wizards.com/"), None)
    components = [link for link in item["links"] if link["kind"] == "component"]
    note = item["buying_note"]
    isbn = item.get("isbn") if local_shop else None
    isbn_line = ""
    if isbn:
        instruction = re.search(r" Ask for ISBN \d{13}(?: \(([^)]*)\))?\.", note)
        code = f' <span>· {escape(instruction[1])}</span>' if instruction and instruction[1] else ""
        isbn_line = f'<p class="identifier">ISBN <strong>{escape(isbn)}</strong>{code}</p>'
        if instruction:
            note = note[:instruction.start()] + note[instruction.end():]
    tags = [label for show, label in (
        (ask_first, "Ask me first"),
        (preorder, "Preorder"),
        (item["stocking_stuffer"], "Stocking stuffer"),
        (item["repeat_welcome"], "More welcome"),
    ) if show]
    if item.get("desirability") is not None:
        tags.append(f"My rating {item['desirability']}/4")
    badges = "".join(f'<span>{label}</span>' for label in tags)
    edition = "Local game shop exclusive alternate cover" if local_shop else item.get("format")
    source = next((link for link in item["links"] if link.get("price_source")), None)
    primary = local_shop
    if not primary and not ask_first and not components:
        products = [link for link in item["links"] if link["kind"] == "product"]
        primary = next((link for link in products if link.get("preferred")), source if source in products else None)
        if not primary and price["status"] == "verified":
            primary = next((link for link in products if link.get("evidence")), None)
    primary_actions = ""
    if primary:
        label = "Find a local game shop" if local_shop else f'View at {primary["retailer"]}'
        if primary.get("preferred") and primary.get("price_usd") is not None:
            label += f' · ${primary["price_usd"]:.2f}'
        primary_actions = external_link(primary, label, name, "primary-shop")
    if components:
        primary_actions = (
            '<p class="purchase-instruction">Two required components</p><div class="component-links">'
            + "".join(external_link(link, link["label"] + f' · ${link["price_usd"]:,.2f}', name, "primary-shop")
                      for link in components)
            + '</div>'
        )
    alternatives = [link for link in item["links"] if link is not primary and link not in components]
    links = "".join(retailer_row(link, name, prices_on, research_on, ask_first) for link in alternatives)
    action = "Compare versions" if ask_first else "More listings" if primary or components else "Listings & details"
    caption = photo.get("caption", "")
    price_label = PRICE_LABELS[price["status"]]
    comparison = price.get("compare_at_usd")
    store = f' · {source["retailer"]}' if source and source["kind"] == "product" and price["status"] == "verified" else ""
    status = listing_status(basis) if price["status"] == "verified" and source and not preorder else ""
    if ask_first:
        status = ""
    primary_evidence = primary.get("evidence", "") if primary and not local_shop else ""
    if local_shop and status:
        status = f'{source["retailer"]}: {status.lower()}'
    basis_details = f'<p class="price-basis"><strong>Price source</strong> {escape(basis)}</p>' if basis else ""
    local_note = f'<p class="price-basis">{escape(note)} Ask your local shop to confirm stock and price.</p>' if local_shop else ""
    return f"""
      <article class="gift snow-ledge" data-id="{item_id}" aria-labelledby="title-{item_id}">
        <figure class="product-photo">{picture}{f'<figcaption>{escape(caption)}</figcaption>' if caption else ''}</figure>
        <div class="gift-main">
          <div class="card-body">
            <p class="category-line">{escape(department)}</p>
            <h2 id="title-{item_id}" tabindex="-1">{escape(name)}</h2>
            {f'<p class="edition">{escape(edition)}</p>' if edition else ''}
            {f'<p class="tags">{badges}</p>' if badges else ''}
            {f'<p class="buying-note">{escape(note)}</p>' if not local_shop else ""}
            {isbn_line}
            {f'<div class="local-action">{primary_actions}</div>' if local_shop else ""}
          </div>
          <div class="price-line">
            <strong>{price_text(price)}</strong>
            {f'<span>Compare at ${comparison:,.2f}</span>' if comparison is not None else ''}
            {f'<span>{escape(f"{price_label}{store} · {prices_on}")}</span>' if price["usd"] is not None else ''}
            {f'<span class="availability">{escape(status)}</span>' if status else ''}
          </div>
        </div>
        <div class="shopping-actions{" split-actions" if primary and not local_shop and not primary_evidence else ""}">
          {f'<div class="primary-actions">{primary_actions}{f"<p>{escape(primary_evidence)}</p>" if primary_evidence else ""}</div>' if primary_actions and not local_shop else ''}
          <details class="shops"><summary aria-label="{escape(action)} for {escape(name)}">{action}</summary>
            <div class="shop-details">{local_note}{basis_details}<ul class="retailers">{links}</ul></div>
          </details>
        </div>
      </article>"""


def build(output, standalone=False):
    catalog = json.loads((ROOT / "data/catalog.json").read_text())
    config = json.loads((ROOT / "config/site.json").read_text())
    items = catalog["items"]
    departments = dict.fromkeys(item["category"] for item in items)
    shortcuts = []
    budgets = []
    gift_lists = []
    for index, collection in enumerate(config["collections"]):
        label = escape(collection["label"])
        limit = collection["where"].get("reference_price.usd", {}).get("lt")
        if limit is not None and len(collection["where"]) == 1:
            budgets.append(f'<button type="button" name="budget" value="{limit}" data-legacy-collection="{index}" aria-pressed="false">{label}</button>')
            continue
        gift_lists.append((str(index), collection["label"]))
        if collection.get("shortcut"):
            shortcuts.append(f'<button type="button" name="collection" value="{index}" aria-pressed="false">{label}</button>')
    for category in config.get("departmentShortcuts", []):
        if category in departments:
            label = escape(DEPARTMENTS.get(category, (category, ""))[0])
            shortcuts.append(f'<button type="button" name="department" value="{escape(category)}" aria-pressed="false">{label}</button>')
    prices_on = short_date(catalog["reference_prices_checked_on"])
    research_on = short_date(catalog["retailer_research_on"])
    manifest = ROOT / "data/product-images.json"
    photos = json.loads(manifest.read_text())
    page = Template((ASSETS / "catalog.template.html").read_text()).substitute(
        year=catalog["year"], count=len(items), shortcuts="".join(shortcuts), budgets="".join(budgets),
        cards="".join(card(i, n, photos, standalone, prices_on, research_on) for n, i in enumerate(items)),
        department_options=options((k, DEPARTMENTS.get(k, (k, ""))[0]) for k in departments),
        collection_options=options(gift_lists),
        formats=facet_options(i["format"] for i in items if i.get("format")),
        retailers=facet_options(link["retailer"] for i in items for link in i["links"]),
        tags=facet_options(tag for i in items for tag in i["tags"]),
        statuses=options(PRICE_LABELS.items()), sorts=options((s, SORT_LABELS[s]) for s in config["sortOptions"]),
        notes="".join(f"<li>{escape(n)}</li>" for n in catalog["gift_notes"]),
        catalog=inline_json({"items": items}),
        config=inline_json({**{k: config[k] for k in ("collections", "sortOptions", "defaultSort", "snow")},
                            "posthog": None if standalone else config.get("posthog")}),
        css=(ASSETS / "catalog.css").read_text(), javascript=(ASSETS / "catalog.js").read_text(),
    )
    output.write_text(re.sub(r"(?m)^[ \t]+$", "", page))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--standalone", type=Path, metavar="FILE", help="embed product photos in a portable copy")
    args = parser.parse_args()
    build(args.standalone or ROOT / "index.html", standalone=bool(args.standalone))
