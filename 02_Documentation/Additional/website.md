# CivicResolve website

## Running locally

Use Node.js 24 with the root workspace dependencies installed. Start the CivicResolve API on loopback port 8741 with the normal project setup. Use the full Datasets pack to reproduce the website’s 30 service categories. The starter pack has a smaller catalogue. Check that the worker and scheduler are running for background processing.

Run `npm run site` to build the desktop renderer and serve it alongside the website on [port 4173](http://127.0.0.1:4173/). For an existing renderer build, `node apps/site/server.mjs` starts the server directly. The server binds to IPv4 loopback. Set `PORT` to use another port.

The browser app under `/app/` calls the same origin. The website forwards `/api/v1/` to the local API. Electron keeps the original direct connection. The browser has no Electron preload or native vault, so pending drafts do not survive a page reload. The app and site are demonstrations. Use sample data.

## Public tracking links

Open `/app/?ref=CR-0123456789ABCDEF&lang=mr` with a real public reference in place of the example. The tracker opens on the sign-in screen and in the signed-in citizen sidebar. The client also accepts `/app/?lang=hi#ref=CR-0123456789ABCDEF`. Available languages are `en`, `mr` and `hi`.

Preserve the query string and stream `/api/v1/events/stream` without proxy buffering. Configure Electron and Expo with the site origin serving `/app/`. Mobile handles URLs delivered to the app via Expo Linking. Opening HTTPS links directly in an installed app requires domain association on the host and platform configuration. The browser tracker works independently.

## Downloads

Build Linux and Android packages with the [packaging instructions](packaging.md). The server checks for the three files listed in `apps/site/server.mjs` at startup. Missing packages appear as unavailable. After changing the binaries, restart the site and verify [the checksum manifest](http://127.0.0.1:4173/downloads/SHA256SUMS.txt) against the files downloaded from this server.

The Android preview uses a test signing key. When no endpoint was bundled, enter the trusted HTTPS origin of a running deployment at launch. For example, use the deployment’s origin without an API path. The device needs access to that server. The workstation’s loopback address will not reach it from another device. Linux x64 packages are unsigned and expect a local API. Use the web app on other platforms.

## Contact inbox

The form accepts a reply address, topic and message of 10 to 2,000 characters. Submissions require a matching origin, use bound SQLite parameters and return a reference after the write succeeds. The server accepts five valid submissions per minute per socket address. The inbox defaults to `.cache/site-inbox/messages.sqlite`. Override `SITE_INBOX` with a persistent private path outside any public directory. Use the same environment when running `npm run site:inbox` to review messages on the host. There is no public inbox endpoint or email delivery. Only authorized operators should access the database or terminal output. Define contact retention and deletion before accepting real submissions.

## Verification and hosting

With Playwright Chromium installed and the desktop renderer built, run `node scripts/site-e2e.mjs`. Set `SITE_TEST_API=1` for a live synthetic login using the local demo configuration. Tests use a separate temporary inbox and write screenshots under `.cache/`.

For public hosting, put a trusted HTTPS proxy in front of the site and configure `SITE_ORIGIN` to the exact public origin without a trailing slash. Configure request limits at ingress, since the loopback proxy shares one source address. Keep the demo API private until authentication, infrastructure, release signing and data handling are reviewed. Never serve the repository root as a static directory.
