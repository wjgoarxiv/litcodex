# README media and credits

The outlined ASCII image presents the same banner and `LIT · codex` lockup as the
copyable code block on the media pages ([English](../../media.md), [한국어](../../media-Ko-KR.md)).
It needs no installed font. The original characters remain available in each page's expandable section. Its outlined
JetBrains Mono glyphs retain the upstream [SIL Open Font License](./JetBrainsMono-OFL.txt).

The assets in this directory are documentation artwork and are excluded from npm and
installed marketplace payloads.

The local badges describe the current release and the product's
[MIT license](../../../LICENSE). They are static Shields-style images, with dark
lettering on the orange candidate field and lime license field. They do not
report registry availability or CI results.

The `book-open`, `play` and `shield-check` icons come from
[Lucide at commit 2bfb9bb1bae5d74f6a9f81640ddd8bccc2c71860](https://github.com/lucide-icons/lucide/tree/2bfb9bb1bae5d74f6a9f81640ddd8bccc2c71860).
Their strokes use the Ignition lime color. The complete upstream
[ISC and applicable Feather MIT notices](./Lucide-LICENSE.txt) are retained.
Only these three icons are used and distributed here.

The landing pages lead with the motion cover at `../cover-motion.webp`
(SHA-256 `255a64071770665f454747530e496a3bfc7580fd3a72daf4a9b6f9262bcc0d99`,
1,151,050 bytes). It is a looping 960x640 animated WebP: a terminal in the sunset look with the LitCodex
hud card, a pixel LITFAMILY wordmark and a striped half-sunk sun. When reduced motion is
preferred, the READMEs show `../cover-motion-still.webp`
(SHA-256 `c4631f03d65abc3e4db10b5c2983d37993d00ed36662d79f25a77c7924a7944c`,
65,618 bytes), a still of the same picture. The package README loads identical
copies from the published package's `readme-assets/` directory. The cover is
documentation artwork, not a registry-availability claim.

The `diagrams/` and `schematic/` folders hold explainer pictures. The reference pages
([English](../../reference.md), [한국어](../../reference-Ko-KR.md)) show the route a `lit` prompt takes and the same route
drawn as a process plant. The `install-map` and `core-extensions` pictures show older counts, so no page uses them now. Each comes in a light and a dark copy per language, and the plant
also has a moving dark copy. They stay in the repository and are not packed into npm.
