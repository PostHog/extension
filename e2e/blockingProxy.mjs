import http from 'node:http'

/** Where the panel sends usage data. */
export const USAGE_HOST = 'internal-cf.posthog.com'

/** Refuses every connection to the internet, and lists the hosts the browser asked for. */
export async function startBlockingProxy() {
    const hosts = []
    const server = http.createServer((_request, response) => response.writeHead(502).end())
    server.on('connect', (request, socket) => {
        hosts.push(request.url.split(':')[0])
        // The browser can drop the connection first, and an error without a listener ends the test.
        socket.on('error', () => {})
        socket.end('HTTP/1.1 502 Bad Gateway\r\n\r\n')
    })
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
    return { port: server.address().port, hosts, stop: () => server.close() }
}
