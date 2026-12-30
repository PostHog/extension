import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
    resolve: { alias: { '~': fileURLToPath(new URL('./src', import.meta.url)) } },
    define: {
        __POSTHOG_EXTENSION_SAFARI_REDIRECT_URI__: JSON.stringify(
            'https://posthog.com/oauth/browser-extension/callback'
        ),
        __POSTHOG_EXTENSION_CLIENT_ID__: JSON.stringify(
            'https://posthog.com/.well-known/oauth/browser-extension/client-metadata.json'
        ),
    },
    test: {
        environment: 'jsdom',
        environmentOptions: { jsdom: { url: 'http://localhost/project/997' } },
        globals: true,
        setupFiles: ['./src/test/setup.ts'],
        include: ['src/**/*.test.{ts,tsx}', 'scripts/**/*.test.ts'],
        clearMocks: true,
        // posthog-js keeps state in its module, and a test that resets modules needs a fresh copy.
        server: { deps: { inline: ['posthog-js'] } },
        css: false,
    },
})
