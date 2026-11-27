# Image File Optimization, Metadata & Image SERP Reference

Use this reference when an image review includes markup snippets, local file conversion, IPTC/XMP metadata embedding, or Google Images competitive analysis.

## 1. Progressive `<picture>` Pattern & Next-Gen Formats

Prefer AVIF or WebP with explicit dimensions to prevent CLS and protect the observed LCP image (`fetchpriority="high"`):

```html
<picture>
  <source srcset="hero.avif" type="image/avif">
  <source srcset="hero.webp" type="image/webp">
  <img src="hero.jpg" alt="Descriptive context" width="1200" height="630" fetchpriority="high" decoding="async">
</picture>
```

Responsive delivery (`srcset` + `sizes`) for multi-viewport layouts:

```html
<img
  src="image-800.jpg"
  srcset="image-400.jpg 400w, image-800.jpg 800w, image-1200.jpg 1200w"
  sizes="(max-width: 600px) 400px, (max-width: 1200px) 800px, 1200px"
  alt="Description" width="800" height="600" loading="lazy" decoding="async">
```

*Note*: Monitor JPEG XL browser rollout before deploying without fallback; Chromium announced a Rust decoder restoration in late 2025, not yet a universal baseline across browsers.

## 2. Local File Conversion & Metadata Pipeline

Check available local binaries first (`which exiftool cwebp convert ffmpeg`):
- **WebP conversion**: `cwebp -q 82 -metadata all input.jpg -o output.webp` (or `convert input.jpg -quality 82 output.webp`)
- **AVIF conversion**: `ffmpeg -i input.jpg -c:v libaom-av1 -crf 30 -still-picture 1 output.avif`
- **IPTC / XMP attribution**: WebP supports EXIF and XMP (not native IPTC); `exiftool` handles mapping automatically when injecting `Creator`, `Credit`, `CopyrightNotice`, `Title`, and `Description`. Note that metadata assists rich-result attribution/display, not organic ranking.

## 3. Competitive Image SERP Analysis

When an image SERP export or verified DataForSEO Images connector is available:
- Record keyword, market, language, capture date, and depth.
- Summarize **domain dominance** (top domains by image count), recurring **title/alt phrasing patterns**, **format share** (`WebP`/`JPEG`/`PNG`), and pages ranking organically without image-pack visibility.
- Missing connector/export leaves image SERP benchmarks unobserved—skip cleanly and rely on on-page checks.
