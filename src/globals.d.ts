/** The OAuth client ID, which the build can replace for local development. */
declare const __POSTHOG_EXTENSION_CLIENT_ID__: string

declare module '*.scss'
declare module '*.css'
declare module '*.png' {
    const url: string
    export default url
}
