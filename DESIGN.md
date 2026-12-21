# HabitCoach · the visual system

The reference is built around one large flat red field, a dark angular silhouette, two sharp pale highlights and a much smaller area of warm skin tones. The high contrast defines the focal point. Brush texture lives inside the illustration. The surrounding space is quiet.

## Palette in use

| Reference sample | Where it goes in the app |
| --- | --- |
| Vermilion `#9a1413` | A single red panel for the month’s total. Brighter coral `#ff7369` makes controls legible on dark surfaces. |
| Ink `#0d151b` and graphite `#182329` | The dark canvas `#0c1219` and slightly lighter panels `#151f2a` separate information without heavy shadows. |
| Slate `#283a48` and `#334957` | Edges, tracks, the prior-period line and blue progress highlights. |
| Warm clay `#bb8b75` and pale highlights | Peach progress arcs, cream hero type, payment cards and brass coin edges. |

The wallet, cards and coins put everyday spending next to the monthly total. The left side stays clear for numbers. The reference image itself isn't part of the app. The self-hosted DM Sans family uses tabular figures for comparison. The mobile layout brings the total, today's spending and savings rings ahead of the trend chart. Navigation moves to the bottom on smaller screens. Light and system themes are available in Settings.

The [wallet mark](app/icon.svg) uses a coral pocket, a cream card and a brass clasp on navy. Run `node scripts/icons.mjs` from the project root to render the multi-size browser favicon, Apple touch icon and web app icons. The maskable icon has extra inset for launcher crops. The spending and savings rings stay reserved for values.

## Progress and motion

The overview stacks up to three goal rings, outermost first. Each goal has its own label, percentage, and amount. The separate monthly budget ring shows the share **used**, with the remaining or excess amount alongside. A spending limit doesn't trigger a celebration.

Goal percentages round down. A successful save that crosses the target opens a completion dialog. The arcs draw clockwise, staggered by 110 ms. A short burst, pulse and checkmark finish the sequence. Replay is visual only. Reduced motion shows the final checkmark immediately. The dialog can be dismissed by keyboard or touch.

The artwork is independent of the charts: [progress SVG](components/Rings.tsx), [completion dialog](components/GoalCelebration.tsx), [keyframes](app/rings.css), [theme](app/globals.css), [mobile layout](app/mobile.css).

## Artwork provenance

[Wallet and coins](public/wallet.webp) was made with the built-in image generation tool and encoded as transparent WebP for the dashboard and Coach. Final prompt:

> Use case: stylized-concept
> Asset type: Transparent cutout for a personal spending dashboard on a deep crimson background.
> Primary request: A handsome compact midnight navy blue leather wallet with a crisp folded edge and a little brass snap on a short leather clasp. One coral payment card and a pale cream card peek from the top at slightly different angles. A short stack of three warm brass coins beside the wallet at its lower left, one coin casually leaning on the stack. The wallet is the hero.
> Style/medium: Bespoke editorial illustration, hand-painted gouache with deliberately angular planes of light and shadow and subtle dry-brush texture; bold, graphic, sophisticated silhouette that reads even at a small size.
> Composition/framing: One centered, compact, nearly square still life, slight three-quarter view from above. Keep the entire wallet and all coins in frame with a small clear margin all around.
> Lighting/mood: Warm light catching the slim edges, ink-blue shadows, restrained depth.
> Constraints: Genuinely transparent background. No lettering, branding, text, currency symbols, numbers, watermarks, animals, people, floating decorations, flares, interface, or scenery.
