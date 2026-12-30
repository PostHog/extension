---
npm/@posthog/extension: minor
---

You now connect to PostHog first and choose the project on the consent screen. The extension no longer needs you to be logged in to PostHog in the same browser. You can connect several projects and switch between them in the panel's settings. After this update, everyone connects once more, chooses the PostHog host again if it isn't PostHog Cloud US, and starts from the default settings on each website. That turns **Hide PII** off, so turn it on again before you take a screenshot. You can disconnect a project in the panel's settings, which also revokes its access in PostHog. A self-hosted PostHog needs a version that supports this.
