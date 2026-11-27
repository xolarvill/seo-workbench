# Product Page Checklist & Product Schema Reference

Use this reference when auditing an individual e-commerce product template or generating Schema.org `Product` markup.

## 1. Product On-Page Checks
- **Title tag**: Primary product name + key differentiator + brand; clear and scannable before truncation (~55–60 chars).
- **Meta description**: Key benefit + clear pricing/shipping signal (when factual and visible on page) + next action.
- **Heading structure**: Single H1 matching the product name; logical H2s (features, specs, reviews, related products) without duplicating H1 across color/size variants unless canonicalized cleanly.
- **Images**: Descriptive alt text and filenames, modern format (WebP/AVIF + fallback), >= 800px high-res photos for Google Shopping eligibility (hero, detail, in-context), lazy loading below fold only.
- **Internal linking**: Breadcrumbs (`Home > Category > Subcategory > Product`), contextual links back to category hubs, related/compatible products.
- **Content depth**: Unique product copy (avoid unmodified supplier boilerplate), scannable specs table, genuine customer reviews/Q&A where available. Judge completeness by buyer usefulness rather than rigid word-count minimums.

## 2. Google Merchant Product Schema
Validate visible page facts before outputting JSON-LD (never invent prices, ratings, SKUs, or return policies):

- **Required**: `@type: Product`, `name`, `image` (array, >=1 high-res URL), `description`, `brand.name`, `offers` (`url`, ISO 4217 `priceCurrency`, numeric-string `price` without currency symbols, full `https://schema.org/...` `availability` enum, `seller.name`).
- **Recommended**: `sku`, `gtin13`/`gtin14`/`mpn`, `aggregateRating` (`ratingValue` + `reviewCount`), `review`, `color`/`material`/`size`, `shippingDetails`, `hasMerchantReturnPolicy`, ISO 8601 `priceValidUntil`.
- **Cross-check**: Follow the canonical [schema](../../schema/SKILL.md) skill for rich-result eligibility vs. vocabulary validity.
