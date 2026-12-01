# Production mode & remote access

CareerPilot is built to run on your own PC. Development mode (`start-project.bat`) runs the API on
`127.0.0.1:3000` and the Angular dev server on `localhost:4200`. **Production mode** compiles everything and
serves the API *and* the web app from a single loopback port - faster, and the right shape for remote access.

## Start in production mode

```bat
start-production.bat              :: build + migrate + run on http://localhost:8080
start-production.bat --no-build   :: run the last build
```

| Variable (`.env`) | Default | Meaning |
| --- | --- | --- |
| `PROD_PORT` | `8080` | Loopback port (does not clash with the dev stack on 3000/4200) |
| `PUBLIC_URL` | `http://localhost:8080` | The URL you open. An `https://` URL turns on `Secure` cookies automatically |

Production startup refuses to run with the placeholder secrets from `.env.example` (`setup-env.mjs` generates real ones).

What production mode adds:

- **Strict Content-Security-Policy** on the web app: scripts only from the app itself (no inline JavaScript at all),
  no third-party origins, `frame-ancestors 'none'`, `object-src 'none'`, `no-referrer`. Inline *styles* are allowed
  because the component library injects theme styles at runtime.
- Hashed JS/CSS cached for a year (`immutable`); `index.html` never cached, so updates show up immediately.
- Client-side routes fall back to `index.html`; unknown asset files return a real 404; path traversal is blocked.
- The API keeps its own headers (helmet), CORS restricted to `PUBLIC_URL`, CSRF and rate limits unchanged.

## Remote access with Cloudflare Tunnel (free)

The server only listens on `127.0.0.1` - there is never an open port on your router. To reach it from your
phone or another network, use a Cloudflare Tunnel (free plan; you need a domain on Cloudflare):

1. Install `cloudflared`: <https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/>
2. `cloudflared tunnel login`
3. `cloudflared tunnel create careerpilot`
4. `cloudflared tunnel route dns careerpilot careerpilot.<your-domain>`
5. Create `%USERPROFILE%\.cloudflared\config.yml`:

   ```yaml
   tunnel: careerpilot
   credentials-file: C:\Users\<you>\.cloudflared\<tunnel-id>.json
   ingress:
     - hostname: careerpilot.<your-domain>
       service: http://127.0.0.1:8080
     - service: http_status:404
   ```

6. In `.env` set `PUBLIC_URL=https://careerpilot.<your-domain>` (this enables Secure cookies and the CORS origin),
   then run `start-production.bat` and `cloudflared tunnel run careerpilot`.
7. **Strongly recommended:** add a Cloudflare Access policy (Zero Trust → Access → Applications, free for up to
   50 users) so only your email can even reach the login page.
8. If you use Gmail / Google Calendar remotely, add `https://careerpilot.<your-domain>/api/email/oauth/callback`
   as an extra *Authorized redirect URI* in your Google OAuth client.

Keep `REGISTRATION_MODE=single-user` so nobody else can create an account.

## Backups

`backup-database.bat` (see [operations.md](operations.md)). Schedule it with Windows Task Scheduler for daily backups.
