import http from 'node:http'

const PAGE = `<!doctype html>
<title>Example site</title>
<h1>Pricing</h1>
<button id="sign-up" data-attr="sign-up">Sign up</button>
<p>Plans for every team.</p>`

/** A website with a strict policy, so the tools must not depend on what a site allows. */
export async function startTestSite() {
    const server = http.createServer((_request, response) => {
        response
            .writeHead(200, {
                'Content-Type': 'text/html',
                'Content-Security-Policy': "default-src 'self'; script-src 'none'; style-src 'none'",
            })
            .end(PAGE)
    })
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
    return { url: `http://127.0.0.1:${server.address().port}/`, stop: () => server.close() }
}
