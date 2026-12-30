import type { AuthFailure } from '~/logics/panel/extensionAuthLogic'

export const CONNECT_FAILURE_MESSAGES: Record<AuthFailure, string> = {
    cancelled: 'The sign-in window closed before it finished. Connect again to use the tools.',
    'page-unavailable': "PostHog's sign-in page didn't load. Check your connection, then connect again.",
    rejected: "Couldn't connect to PostHog. Connect again.",
    'not-one-project': 'The extension works with one project at a time. Connect again and choose only one project.',
    'no-access':
        "You don't have access to the extension in that project. Ask a project admin for access, or connect to another project.",
    'unregistered-extension':
        "This copy of the extension can't sign in, because its ID is different from the one in your browser's extension store.",
    'no-answer': "Couldn't start the sign-in. Close this panel, open it again, then connect.",
}
