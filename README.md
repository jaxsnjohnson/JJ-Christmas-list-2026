# JJ’s Christmas List · 2026

[Open the wishlist](index.html) or download [the portable copy](downloads/JJs-Christmas-List-2026.html). Both work offline. The Pages entry loads small WebP product images from `assets/products/` as the reader browses. The portable copy embeds the same photos in one file. The [photo credits and source pages](data/product-images.json) identify the edition or example pictured. Product cutouts use WebP transparency. The remaining images retain complete printed covers, packaging or backgrounds where a cutout would lose detail.

Edit the [catalog](data/catalog.json), [settings](config/site.json) or [page sources](assets/). Each gift has a first-person `buying_note` for the person choosing the gift, a dated reference price, and separate retailer evidence. Rebuild with the Python standard library:

```sh
python3 scripts/check_catalog.py
python3 scripts/build_site.py
python3 scripts/build_site.py --standalone downloads/JJs-Christmas-List-2026.html
```

The GitHub Pages entry uses relative paths and needs `index.html` and `assets/products/` in the published folder. With analytics disabled, browsing makes no third-party requests. The snow switch remembers its setting. Up to 32 flakes enter from the top of the viewport. A mouse can push falling flakes aside or brush snow along a card’s edge. Brush a mound together until it forms a ball. Push two balls together to stack them, then add a third to finish the snowman. Settled snow and snowmen scroll with their card. Run `node scripts/check_snow.cjs` with Playwright available to check these interactions and reduced motion.

The [current desktop preview](concepts/midnight-interactive-preview.webp) shows the browsing layout. The [mobile before-and-after comparison](concepts/ux-before-after.webp) shows the same shared D&D view in both versions.

Keyboard, touch, high-contrast and enlarged-text regression checks run with `node scripts/check_accessibility.cjs` when Playwright is available.

## Earlier visual concepts

These four image studies were part of design selection. Their product art and prices are illustrative. The interactive catalog uses the shopping data.

![Four layouts for the Christmas list](concepts/overview.webp)

| Design | How it works |
| --- | --- |
| [Midnight Snow](concepts/midnight-snow.webp) | An alpine night sky over a navy list. Fine snow collects on the filter rail and the tops of gift rows. Open a row to compare retailers. |
| [Holly Catalog](concepts/holly-catalog.webp) | An illustrated red-and-green mail-order catalog. Department tabs and a large stocking-stuffer tile encourage browsing by interest. |
| [Garnet & Gold](concepts/garnet-gold.webp) | A burgundy gift ledger beside a generous product photograph. Selecting a gift brings its exact version and retail options into focus. |
| [Winter Index](concepts/winter-index.webp) | A compact white-and-cobalt table. Lined-up prices make scanning easy, and edition notes expand in place. |

The [ImageGen prompts](concepts/prompts.md) are preserved alongside the full-size WebP images. Visual references include the white paper-cut shapes in the [USPS Winter Whimsy stamps](https://about.usps.com/newsroom/national-releases/2024/1010-usps-releases-a-flurry-of-winter-whimsy-stamps.htm), the illustrated departments in the [1960 Sears Christmas Book](https://christmas.musetechnical.com/ShowCatalog/1960-Sears-Christmas-Book), and the product hierarchy in [Fortnum & Mason’s Christmas brochure](https://ebrochure.fortnumandmason.com/The-Christmas-Brochure-2026/).

## Catalog and shopping links

The [original export](data/2026_christmas_list.json) records JJ’s requests and November 26 reference prices. Edit [catalog.json](data/catalog.json) to maintain the enriched list. Keep each gift’s ID stable when reordering or renaming it.

- The original 66 gifts retain their order, including 62 supplied prices, three estimates and one pending fragrance choice. WizKids blind boosters and paintable miniatures follow them, each with its own dated reference price.
- Gift-level prices cover the requested purchase before tax and shipping. Retailer links can have separate prices. November 27 is the alternate-link research date. A retailer snapshot can be older, and its evidence field records age or availability caveats when known. Keep the snapshot date context with any displayed offer.
- Each gift has at least two destinations. Product listings, required components, examples, retailer searches and references have distinct labels. Gifts with a version to confirm show comparison links. Some maker-direct gifts have one confirmed seller. A second link can help find local stock or confirm a specification.
- Budget filters use the numeric gift reference price. Put unpriced items last in either price sort and exclude them from budget ranges. Show estimated amounts with “about.” For the LTT gift, the complete reference price is $29.98 and both $14.99 components are required. The Framework keyboard’s $99 price includes its deposit and its reported shipping window falls after Christmas.
- All six official D&D books have a local game shop locator, a searchable alternate-cover ISBN and online listings for that edition. Doctor Who buying notes give the requested sets’ UPCs. BLEU DE CHANEL needs a concentration and bottle size. Terre d’Hermès EDT is a proposed match. Retain these notes anywhere the item is shown for purchase.

Check the catalog with `python3 scripts/check_catalog.py`. The check covers IDs, price states, link kinds, multiple destinations, URL query fields and alternate-cover ISBN checksums and store locators for official D&D books. The only permitted query fields select a product variant or carry a retailer search term. External shopping links use `rel="noreferrer noopener"`.

## Browsing and customization

[Site configuration](config/site.json) defines the available sorts, facets, collection rules, snowfall limits and optional PostHog settings. A collection uses exact field equality, tag membership, or a strict numeric upper bound. Budget rules match numeric values only.

The **Sort by** menu above the gifts includes price in either direction, most wanted, name, department and original list order. To rate a gift, add an integer `desirability` field to its entry in [catalog.json](data/catalog.json) and rebuild both copies. Use 4 for a top pick and 0 for the lowest priority. Omit the field or use `null` for an unrated gift. Most wanted sorts scored gifts first and preserves list order within ties.

Stocking stuffers are compact items with reference prices up to and including $25, such as standard disc cases, sleeves, candy boxes and small tools. The two candle packs and the large bags of pretzels and popcorn sit outside this collection. “More welcome” follows JJ’s express preference for the sleeves and both Target candle packs. Edit the booleans on any gift to change its collections.

Shoppers can search gift names, notes and identifiers, combine filters, and share filtered views via a URL fragment. Sort preferences stay on their device. Stocking stuffers and More welcome have gift-list shortcuts. Food & snacks selects the snack department and can be combined with either gift list and either budget button. D&D alternate covers are in More filters → Gift list. The filter controls show active selections, including those restored from shared links. A shortcut back to filters appears as shoppers scroll through the gifts.

## Delivery and performance

The published page pre-renders gift names, notes, images and store links as HTML. Sorting, filtering and optional snowfall run in the browser. The concept boards and source catalog are development assets and stay out of the browsing path.

GitHub Pages is the proposed origin. Once a hostname is chosen, verify it with GitHub, add it in Pages settings and point the Cloudflare subdomain CNAME at `jaxsnjohnson.github.io`. Use DNS-only during origin certificate setup. After HTTPS works for the custom hostname at Pages, enable Cloudflare proxying with Full (strict) TLS. Use hashed filenames for long-lived assets and short/revalidated caching for HTML and the catalog. Verify both the origin path and the proxied hostname after deployment. [GitHub Pages custom domains](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site) · [Cloudflare Full (strict)](https://developers.cloudflare.com/ssl/origin-configuration/ssl-modes/full-strict/)

PostHog uses the [single-event capture API](https://posthog.com/docs/api/capture#single-event) on the hosted HTTPS site. To connect the dedicated Christmas Wishlist project, put its public project token in `posthog.projectToken`, select the corresponding `options.api_host` and set `enabled` to true, then rebuild. Only the public ingestion token belongs in the browser. The implementation sends the three explicitly configured events with a random identifier held in page memory. Free-text searches, destination URLs and referrers are excluded. The portable copy and browsers signaling Do Not Track or Global Privacy Control skip analytics.
