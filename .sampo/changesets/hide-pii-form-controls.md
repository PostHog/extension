---
npm/@posthog/extension: patch
---

Hide PII now also covers inputs, text areas, selects, images and embeds that match a masking rule themselves, and inputs masked with `maskInputOptions`. It also follows the masking settings of the PostHog project. It now reaches open shadow roots and same-origin iframes.
