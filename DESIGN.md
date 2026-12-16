# HabitCoach · the visual system

The reference is built around one large flat red field, a dark angular silhouette, two sharp pale highlights and a much smaller area of warm skin tones. The high contrast defines the focal point. Brush texture lives inside the illustration. The surrounding space is quiet.

## Palette in use

| Reference sample | Where it goes in the app |
| --- | --- |
| Vermilion `#9a1413` | A single red panel for the month’s total. Brighter coral `#ff7369` makes controls legible on dark surfaces. |
| Ink `#0d151b` and graphite `#182329` | The dark canvas `#0c1219` and slightly lighter panels `#151f2a` separate information without heavy shadows. |
| Slate `#283a48` and `#334957` | Edges, tracks, the prior-period line and blue progress highlights. |
| Warm clay `#bb8b75` and pale highlights | Peach progress arcs, cream hero type, the checkmark and the owl’s face. |

A new horned owl anchors the right of the total. Its gaze leads left to the amount. The left side is free of texture behind the reading area. The reference image itself isn't part of the app. The self-hosted DM Sans family uses tabular figures for comparison. The mobile layout brings the total, today's spending and savings rings ahead of the trend chart. Navigation moves to the bottom on smaller screens. Light and system themes are available in Settings.

## Progress and motion

The overview stacks up to three goal rings, outermost first. Each goal has its own label, percentage, and amount. The separate monthly budget ring shows the share **used**, with the remaining or excess amount alongside. A spending limit doesn't trigger a celebration.

Goal percentages round down. A successful save that crosses the target opens a completion dialog. The arcs draw clockwise, staggered by 110 ms. A short burst, pulse and checkmark finish the sequence. Replay is visual only. Reduced motion shows the final checkmark immediately. The dialog can be dismissed by keyboard or touch.

The artwork is independent of the charts: [progress SVG](components/Rings.tsx), [completion dialog](components/GoalCelebration.tsx), [keyframes](app/rings.css), [theme](app/globals.css), [mobile layout](app/mobile.css).

## Artwork provenance

[Original owl illustration](public/night-owl.webp) generated with the built-in image generation tool, then encoded as WebP for delivery. Final image prompt:

> A wide 3:2 editorial gouache illustration for a personal finance dashboard, a single original great horned owl looking calmly to the left on a completely flat dark vermilion red (#9a1413) field. Use the supplied picture as a style and palette reference only. Create an owl with a bold graphic silhouette, two pointed feather tufts, angular navy and slate-blue planes (#0d151b, #283a48, #334957), narrow cream eyes, small peach hooked beak, warm tan on the chest in simple blocky feather shapes. Hand-painted dry-brush texture with confident broad shadow shapes. Serene, astute and slightly stern. Three-quarter view, waist-up. Anchor the owl on the far right, eyes at about 70% across and 44% down. The entire left 45% must be uninterrupted flat red, including the bottom left. Owl plumage ends off the bottom and right edge. Keep both feather tufts fully visible, with a little red above them. No people, clothing, emblems, props, words, lettering, UI or watermark. Full bleed, no borders.
