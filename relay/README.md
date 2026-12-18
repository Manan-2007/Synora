# Synora portal relay

The college portal's firewall (an AWS WAF in front of the portal) turns away requests from
Vercel's servers, but accepts ordinary home connections. This relay runs on a machine at home and
makes the portal calls for Synora. It is a single file with no dependencies (Node 20+).

## 1. Run it

```bash
openssl rand -hex 32            # a 64-character secret: keep it, you need it twice
RELAY_SECRET=<that secret> node relay/relay.mjs
curl http://127.0.0.1:8787/health      # {"ok":true}
```

Settings (environment variables): `RELAY_SECRET` (required, 32+ characters), `RELAY_PORT` (8787),
`RELAY_BIND` (127.0.0.1), `RELAY_ALLOWED_HOST` (.codebrigade.in), `RELAY_MAX_PER_MIN` (60),
`RELAY_CONCURRENCY` (3), `RELAY_QUEUE_MS` (20000: how long a request over a limit waits before it is refused).

## 2. Keep it running (systemd)

`/etc/systemd/system/synora-relay.service`:

```ini
[Unit]
Description=Synora portal relay
After=network-online.target

[Service]
User=YOUR_USER
WorkingDirectory=/home/YOUR_USER/Synora
EnvironmentFile=/etc/synora-relay.env      # contains: RELAY_SECRET=...
ExecStart=/usr/bin/node relay/relay.mjs
Restart=always

[Install]
WantedBy=multi-user.target
```

`sudo chmod 600 /etc/synora-relay.env && sudo systemctl enable --now synora-relay`

## 3. Reach it from Vercel without opening a port (Cloudflare Tunnel)

Install `cloudflared`, then either run a quick tunnel, whose address changes each restart:
`cloudflared tunnel --url http://127.0.0.1:8787`, or, for a fixed address, create a named tunnel
on a domain you own and point it at `http://127.0.0.1:8787`
(<https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/>).
Use a named tunnel for anything lasting.

## 4. Tell Synora about it (Vercel → Project → Settings → Environment Variables, Production)

| Name | Value |
| --- | --- |
| `PORTAL_RELAY_URL` | the tunnel's https address, e.g. `https://relay.example.com` |
| `PORTAL_RELAY_SECRET` | the same secret as `RELAY_SECRET` (mark it Sensitive) |

Redeploy after adding them. When `PORTAL_RELAY_URL` is not set, Synora calls the portal directly,
as before.

## What it will and won't do

The request and the reply are sealed (AES-256-GCM, key derived from the shared secret; see
`relay/seal.mjs`), so the tunnel in between (ngrok, Cloudflare) sees only ciphertext: no password,
session token or page. It can still see that requests happen, when, and roughly how large.
Synora and the relay must run the same version: update the relay (`git pull`, then
`sudo systemctl restart synora-relay`) **before** deploying Synora, because an old relay can't
read sealed requests. Rotate the secret by changing it in `/etc/synora-relay.env` and in Vercel,
then restarting the relay and redeploying.

Every request needs a valid HMAC signature and a timestamp within a minute. It only calls https
hosts ending in `.codebrigade.in`, only under `/mobilev2/` and `/chalkpadpro/`, and forwards only
a short list of headers. It never logs request or reply bodies (passwords pass straight through),
and it caps itself at 60 requests a minute and 3 at a time (extra requests wait their turn for up to 20 seconds). If it is switched off, Synora's portal
sync reports that the portal can't be reached; nothing is lost.
