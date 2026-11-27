# Hreflang Implementation Formats

Use this reference when generating concrete HTML `<head>`, HTTP `Link` header, or XML sitemap hreflang implementations.

## 1. Choosing an Implementation Method

| Method | Best For | Notes |
|---|---|---|
| HTML `<link rel="alternate">` | Smaller sites (<~50 variants/page) | Visible in `<head>`; every page lists all alternates + itself |
| HTTP `Link:` header | Non-HTML assets (PDFs, media) | Configured via server/CDN edge rules |
| XML Sitemap `<xhtml:link>` | Large, multi-domain, or scaled sites | Centralized maintenance; avoids `<head>` bloat |

## 2. HTML Link Tag Pattern

```html
<link rel="alternate" hreflang="en-US" href="https://example.com/page" />
<link rel="alternate" hreflang="en-GB" href="https://example.co.uk/page" />
<link rel="alternate" hreflang="fr" href="https://example.com/fr/page" />
<link rel="alternate" hreflang="x-default" href="https://example.com/page" />
```

## 3. HTTP Header Pattern

```text
Link: <https://example.com/page>; rel="alternate"; hreflang="en-US",
      <https://example.com/fr/page>; rel="alternate"; hreflang="fr",
      <https://example.com/page>; rel="alternate"; hreflang="x-default"
```

## 4. XML Sitemap Pattern (`xmlns:xhtml`)

Each `<url>` entry must list **all** language alternates (including itself), with up to 50,000 URLs per sitemap file:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:xhtml="http://www.w3.org/1999/xhtml">
  <url>
    <loc>https://example.com/page</loc>
    <xhtml:link rel="alternate" hreflang="en-US" href="https://example.com/page" />
    <xhtml:link rel="alternate" hreflang="fr" href="https://example.com/fr/page" />
    <xhtml:link rel="alternate" hreflang="x-default" href="https://example.com/page" />
  </url>
</urlset>
```
