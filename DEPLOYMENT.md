# Static deployment

Build with `npm install` then `npm run build`. Publish `dist/` only. Production requires no Node server, database, function, storage bucket or signaling service. Node.js 22.12+ is needed for tooling; Node 24 is recommended. Source `.openai/hosting.json` also declares `dist` for Sites hosting.

The app uses `HashRouter` and Vite `base: './'`, so a URL such as `/peerdrop/#/receive` works with subdirectory hosting and no path fallback. Serve `index.html` and assets with their proper MIME types. `file://` is unsupported. Prefer HTTPS; camera, service workers and clipboard APIs are secure-context features. Localhost is the development exception.

## Providers

| Provider         | Setup                                                                                                                                                                                                              |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| GitHub Pages     | Build in CI using Node 24 and `npm ci && npm run build`; upload `dist` with the official Pages artifact/deploy actions. Set Pages source to GitHub Actions. Hash routes avoid a custom 404 rewrite.                |
| Vercel           | Framework: Vite; install `npm ci`; build `npm run build`; output `dist`. No functions or catch-all rewrite required.                                                                                               |
| Netlify          | Build `npm run build`; publish directory `dist`; Node 24. Hash routes work without redirects.                                                                                                                      |
| Cloudflare Pages | Build `npm run build`; output `dist`; Node 24. Do not add Workers/R2/D1 for this app.                                                                                                                              |
| IIS              | Point a static site/virtual directory at `dist`, enable HTTPS, and add `.webmanifest → application/manifest+json` and `.woff2 → font/woff2` MIME mappings if missing. No Node process or URL rewrite is necessary. |
| Nginx            | Serve `dist` as the document root; include MIME types and the cache rules below.                                                                                                                                   |

Example Nginx locations (inside the appropriate HTTPS server block):

```nginx
root /var/www/peerdrop/dist;
include mime.types;
index index.html;
location / { try_files $uri $uri/ =404; }
location = /index.html { add_header Cache-Control "no-cache"; }
location = /sw.js { add_header Cache-Control "no-cache"; }
location /assets/ { add_header Cache-Control "public, max-age=31536000, immutable"; }
add_header X-Content-Type-Options nosniff always;
add_header Referrer-Policy no-referrer always;
add_header Permissions-Policy "camera=(self), microphone=(), geolocation=()" always;
```

For subdirectory hosting, adapt the server location/root and avoid a `Service-Worker-Allowed` scope broader than necessary. Set no-cache/revalidation for `index.html`, `sw.js` and the manifest; hashed assets can be immutable.

Suggested CSP for a standalone static deployment (adjust to your hosting platform):

```text
default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; worker-src 'self' blob:; media-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'
```

Inline styles support dynamic progress widths. Blob workers support camera QR decoding. WebRTC ICE traffic is governed by browser behavior and custom ICE configuration; verify Internet mode with the intended policy. A parent hosting platform may need additional framing directives for its own preview frame; preserve its access controls.

## PWA verification

Use `npm run preview` after a successful build. Load online, wait for `navigator.serviceWorker.ready`, reload so the page is controlled, then switch the browser offline and reload. Confirm all route chunks and fonts load. Restore connectivity before installing an update. Cache storage must contain app assets, not file contents. Installability varies by browser; iOS uses Add to Home Screen.

Static-host access controls govern access to the app shell only. They do not replace WebRTC fingerprint verification or per-file approval. Offline caching does not guarantee a working network path between peers.
