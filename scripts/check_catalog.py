"""Check the wishlist's data and direct outbound URLs. Requires only Python 3."""

import gzip
import json
from pathlib import Path
from urllib.parse import parse_qsl, urlsplit

ROOT = Path(__file__).resolve().parents[1]
# These are the only query fields the catalog uses. They select a variant or search.
QUERY_KEYS = {
    "www.ebay.com": {"_nkw"},
    "www.dragonshield.com": {"variant"},
    "www.sephora.com": {"skuId"},
}


def check():
    raw = (ROOT / "data/catalog.json").read_bytes()
    catalog = json.loads(raw)
    photos = json.loads((ROOT / "data/product-images.json").read_text())
    ids = set()
    total_links = 0
    for item in catalog["items"]:
        key = item["id"]
        if key in ids or not item["name"] or not item["tags"]:
            raise ValueError(f"{key}: duplicate ID or missing title/tags")
        ids.add(key)
        score = item.get("desirability")
        if score is not None and (type(score) is not int or not 0 <= score <= 4):
            raise ValueError(f"{key}: desirability must be an integer from 0 to 4 or null")
        if not item.get("buying_note", "").strip():
            raise ValueError(f"{key}: missing buying note")
        photo = photos.get(key, {})
        for field in ("image", "page"):
            source = urlsplit(photo.get(field, ""))
            if source.scheme != "https" or not source.hostname:
                raise ValueError(f"{key}: missing photo {field} source")
        image_path = ROOT / "assets" / "products" / f"{key}.webp"
        with image_path.open("rb") as image:
            header = image.read(12)
        if header[:4] != b"RIFF" or header[8:12] != b"WEBP":
            raise ValueError(f"{key}: invalid WebP image")
        price = item["reference_price"]
        if price["status"] not in {"verified", "estimate", "unselected_variant"}:
            raise ValueError(f"{key}: unknown reference price status")
        if price["status"] == "unselected_variant":
            if price["usd"] is not None:
                raise ValueError(f"{key}: unselected variant should have no price")
        elif type(price["usd"]) not in (int, float) or price["usd"] < 0:
            raise ValueError(f"{key}: invalid reference price")
        if item["stocking_stuffer"] and (price["usd"] is None or price["usd"] > 25):
            raise ValueError(f"{key}: outside the stocking-stuffer budget")
        urls = set()
        hosts = set()
        for link in item["links"]:
            dest = urlsplit(link["url"])
            keys = {k for k, _ in parse_qsl(dest.query, keep_blank_values=True)}
            if (dest.scheme != "https" or not dest.hostname or dest.username
                    or dest.password or dest.fragment
                    or keys - QUERY_KEYS.get(dest.hostname, set())):
                raise ValueError(f"{key}: unexpected outbound URL {link['url']}")
            if link["url"] in urls:
                raise ValueError(f"{key}: duplicate link")
            if link["kind"] not in {"product", "example", "component", "search", "reference"}:
                raise ValueError(f"{key}: unknown link type")
            if "price_usd" in link and link["kind"] in {"reference", "search"}:
                raise ValueError(f"{key}: price attached to a browsing/reference link")
            urls.add(link["url"])
            hosts.add(dest.hostname.removeprefix("www."))
        if len(hosts) < 2:
            raise ValueError(f"{key}: needs another destination")
        if {"Dungeons & Dragons", "Books"}.issubset(item["tags"]):
            isbn = item.get("isbn", "")
            if (len(isbn) != 13 or not isbn.isascii() or not isbn.isdigit()
                    or sum(int(digit) * (1 if i % 2 == 0 else 3)
                           for i, digit in enumerate(isbn)) % 10):
                raise ValueError(f"{key}: invalid alternate-cover ISBN-13")
            if (isbn not in item["buying_note"] or item["format"] != "Alternate cover"
                    or "Local game shop preferred" not in item["tags"]
                    or "https://locator.wizards.com/" not in urls):
                raise ValueError(f"{key}: missing local-shop edition details")
        total_links += len(urls)
    if photos.keys() != ids:
        raise ValueError("Photo manifest and catalog IDs differ")
    print(f"{len(ids)} gifts with WebP images, {total_links} labeled links, {len(gzip.compress(raw)):,} bytes gzipped")


if __name__ == "__main__":
    check()
