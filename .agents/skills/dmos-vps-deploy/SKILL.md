---
name: dmos-vps-deploy
description: >-
  Production deployment and update runbook for DMOS Engineering on Ubuntu VPS
  (Nginx + systemd `dmosengineering.service` + PostgreSQL + Cloudflare). Use
  whenever the user asks how to pull updates on the server, rebuild Astro SSR
  in production, restart Node safely alongside co-hosted apps, fix root-owned
  `dist/` permissions, or troubleshoot stale UI after deployment.
---

# DMOS Engineering — Production VPS Update & Troubleshooting Runbook

Reference source of truth: [docs/DEPLOYMENT.md](../../../docs/DEPLOYMENT.md) and [deploy/systemd/dmosengineering.service](../../../deploy/systemd/dmosengineering.service).

## Production Architecture Facts
- **Service unit:** `dmosengineering.service` (isolated Node.js SSR process on `127.0.0.1:4321`, running `dist/server/entry.mjs`).
- **OS user:** `dmosapp:dmosapp` (`--no-create-home`, no `sudo`). Always run git/npm commands as `dmosapp` with `HOME=/tmp` and `NPM_CONFIG_CACHE=/tmp/dmos-npm-cache`.
- **App directory:** `/var/www/dmosengineering` (must stay owned by `dmosapp:dmosapp`).
- **Env file:** `/etc/dmosengineering/.env` (`root:dmosapp`, `0640`) — outside the repo, safe from `git reset --hard`.
- **Co-hosted safety:** Restarting `dmosengineering.service` only restarts this app's PID and **never** affects other Node.js services on the same VPS. Never suggest `pkill node` or `killall node`.

## Standard Release Update Procedure

1. **Local machine — push commits first** (always explain why each Git step is needed):
   ```bash
   git push origin main
   ```
2. **VPS — recover ownership only if `sudo npm run build` was previously run as `root`:**
   ```bash
   sudo chown -R dmosapp:dmosapp /var/www/dmosengineering
   ```
3. **VPS — pull & build as `dmosapp`:**
   ```bash
   sudo -u dmosapp bash -c '
     export HOME=/tmp
     export NPM_CONFIG_CACHE=/tmp/dmos-npm-cache
     cd /var/www/dmosengineering
     git fetch origin && git reset --hard origin/main
     # Include `npm ci --no-audit --no-fund` only if package-lock.json changed
     npm run build
   '
   sudo rm -rf /tmp/dmos-npm-cache
   ```
4. **VPS — run DB migrations only if `drizzle/` changed** (safe/idempotent anytime):
   ```bash
   sudo -u dmosapp bash -c '
     cd /var/www/dmosengineering
     node --env-file=/etc/dmosengineering/.env src/db/migrate.ts
   '
   ```
5. **VPS — restart SSR service (required after every `npm run build`):**
   ```bash
   sudo systemctl restart dmosengineering.service
   sudo systemctl status dmosengineering.service
   ```

## Troubleshooting "UI Didn't Update After Build"
1. **Forgot restart:** Astro SSR caches `dist/server/entry.mjs` in RAM until `sudo systemctl restart dmosengineering.service`.
2. **Wrong commit on server:** Verify `git -C /var/www/dmosengineering log -1 --oneline` matches the latest pushed commit on `origin/main`.
3. **Root-owned `dist/`:** If `sudo npm run build` ran as `root`, run `sudo chown -R dmosapp:dmosapp /var/www/dmosengineering` then restart.
4. **Browser / Cloudflare edge cache:** Test with hard refresh / Incognito or **Cloudflare Dashboard → Caching → Purge Everything**.
5. **Local origin health check:**
   ```bash
   curl -sI http://127.0.0.1:4321/ | head -n 10
   ```
