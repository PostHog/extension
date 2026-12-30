/** @type {import('tailwindcss').Config} */
module.exports = {
    content: ['../**/*.{ts,tsx}', '../../node_modules/@posthog/quill/dist/**/*.{js,cjs}'],
    darkMode: ['selector', '[theme="dark"]'],
    important: true,
    theme: {
        // Without Tailwind's palette, a class with a color that the extension doesn't have makes no CSS.
        colors: {
            transparent: 'transparent',
            current: 'currentColor',
            black: 'var(--black)',
            white: 'var(--white)',
            default: 'var(--text-3000)',
            muted: 'var(--muted-3000)',
            border: 'var(--border)',
            'border-bold': 'var(--border-bold)',
            'bg-3000': 'var(--color-bg-primary)',
            'bg-light': 'var(--color-bg-surface-primary)',
            success: 'var(--success)',
            warning: 'var(--warning)',
        },
        extend: {
            backgroundColor: {
                muted: 'var(--muted)',
                'surface-primary': 'var(--color-bg-surface-primary)',
            },
            textColor: {
                primary: 'var(--color-text-primary)',
                'primary-inverse': 'var(--color-text-primary-inverse)',
            },
            borderColor: {
                primary: 'var(--color-border-primary)',
            },
            fontFamily: {
                sans: 'var(--font-sans)',
                mono: 'var(--font-mono)',
            },
            screens: {
                sm: '576px',
                lg: '992px',
            },
            borderRadius: {
                DEFAULT: 'var(--radius)',
                sm: 'var(--radius-sm)',
                lg: 'var(--radius-lg)',
            },
            boxShadow: {
                DEFAULT: 'var(--shadow-elevation-3000)',
            },
        },
    },
}
