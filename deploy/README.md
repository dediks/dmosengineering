# DMOS Engineering — Ubuntu VPS Deployment Runbook (Nginx + systemd + PostgreSQL + Cloudflare)

Production deployment guide for **Ubuntu 22.04 / 24.04 LTS** (supports both a **Fresh Ubuntu VPS** and a **Shared VPS** hosting existing services), fronted by **Cloudflare (DNS Proxy, Origin SSL, and R2 Free Tier)**.

---

## 1. Fresh Ubuntu Bootstrap & Pre-Flight Checks

### 1a. Fresh Ubuntu VPS Package & Firewall Bootstrap (Skip on Existing Shared VPS)
On a brand-new Ubuntu VPS, update packages, install Nginx + PostgreSQL + Node.js 24 LTS (`>= 24.7.0`), and lock down UFW:

```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y curl git rsync ca-certificates gnupg ufw nginx postgresql postgresql-contrib build-essential

# Firewall: expose only SSH, HTTP (80), and HTTPS (443) — keep 4321 & 5432 loopback-only
# IMPORTANT: On cloud VPS providers (e.g. Tencent Cloud Lighthouse), ALSO allow TCP 80 & 443
# in the provider's external Cloud Firewall web console to prevent Cloudflare Error 522.
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable

# Install Node.js 24 LTS (>= 24.7.0 required for native crypto.argon2)
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt install -y nodejs
sudo systemctl enable --now postgresql nginx
```

### 1b. Read-Only Pre-Flight Checks
```bash
free -h && swapon --show          # Verify free RAM & confirm swap exists (recommended: 2 GB swap)
psql --version                    # Must be PostgreSQL 13+ (for built-in gen_random_uuid())
node -v                           # App requires Node.js >= 24.7 (native crypto.argon2)
ss -tlnp | grep -E ':4321|:5432'  # Confirm 5432 is PostgreSQL and 4321 is free
```

### 1c. Add 2 GB Swap (If `swapon --show` is empty)
Strongly recommended on a 2–4 GB RAM VPS so `npm run build` never triggers the OOM killer against PostgreSQL:
```bash
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

### 1d. Isolated Node.js 24/26 (Only If a Shared VPS Requires an Older Global Node)
If `/usr/bin/node` on a shared VPS must remain Node 18/20/22 for legacy apps, install Node 24 LTS cleanly in `/opt/node24`:
```bash
NODE_VER="v24.13.0" # or latest Node 24/26 LTS (>= 24.7.0)
curl -fsSLO "https://nodejs.org/dist/${NODE_VER}/node-${NODE_VER}-linux-x64.tar.xz"
sudo mkdir -p /opt/node24
sudo tar -xJf "node-${NODE_VER}-linux-x64.tar.xz" -C /opt/node24 --strip-components=1
rm -f "node-${NODE_VER}-linux-x64.tar.xz"
/opt/node24/bin/node -v
```
Then point `ExecStart=/opt/node24/bin/node ...` in `deploy/systemd/dmosengineering.service` and prepend `PATH="/opt/node24/bin:$PATH"` when running `npm` commands below.

---

## 2. Create Dedicated Non-Root OS User & Directories
Isolated completely from `root` and `www-data`:
```bash
sudo adduser --system --group --no-create-home dmosapp
sudo mkdir -p /var/www/dmosengineering /etc/dmosengineering /var/lib/dmosengineering/storage /etc/ssl/cloudflare
sudo chown -R dmosapp:dmosapp /var/lib/dmosengineering /var/www/dmosengineering
sudo chown root:dmosapp /etc/dmosengineering
sudo chmod 750 /etc/dmosengineering
```

---

## 3. Create Isolated Least-Privilege Role & Database on PostgreSQL (`127.0.0.1:5432`)
`NODE_ENV=production` rejects superuser accounts (`postgres`, `root`, `admin`); always create a dedicated role:
```bash
sudo -u postgres psql <<'SQL'
CREATE ROLE dmos_app LOGIN PASSWORD 'REPLACE_WITH_STRONG_RANDOM_PASSWORD';
CREATE DATABASE dmosengineering OWNER dmos_app;
REVOKE ALL ON DATABASE dmosengineering FROM PUBLIC;
GRANT CONNECT ON DATABASE dmosengineering TO dmos_app;
\c dmosengineering
GRANT USAGE, CREATE ON SCHEMA public TO dmos_app;
SQL
```
*(App pool size is capped at `max: 10` connections in `src/db/index.ts`.)*

---

## 4. Configure Cloudflare (Domain, SSL, CSP Safety & R2 Free Tier)

1. **DNS Records (Cloudflare Dashboard -> DNS):**
   - `A` `@` -> `<YOUR_VPS_IP>` (**Proxied / Orange Cloud**)
   - `A` `www` -> `<YOUR_VPS_IP>` (**Proxied / Orange Cloud**)
2. **SSL/TLS (Cloudflare Dashboard -> SSL/TLS):**
   - Overview -> Encryption mode: **Full (strict)**.
   - Origin Server -> **Create Certificate** (RSA 2048, hostnames `dmosengineering.com` & `*.dmosengineering.com`, validity **15 years**).
   - Save the certificate and private key on your VPS:
     ```bash
     sudo nano /etc/ssl/cloudflare/dmosengineering.pem
     sudo nano /etc/ssl/cloudflare/dmosengineering.key
     sudo chmod 644 /etc/ssl/cloudflare/dmosengineering.pem
     sudo chmod 600 /etc/ssl/cloudflare/dmosengineering.key
     ```
   - *(Alternatively, use Certbot Let's Encrypt by switching the commented `ssl_certificate` lines in `dmosengineering.conf`.)*
3. **Disable Cloudflare Script-Injection Features (Important for Strict Nonce CSP):**
   - Our middleware sends a strict per-request nonce `Content-Security-Policy` (`script-src 'self' 'nonce-...'`).
   - Turn **OFF** the following in Cloudflare Dashboard so injected scripts are not blocked:
     - **Scrape Shield -> Email Address Obfuscation:** OFF
     - **Speed -> Optimization -> Rocket Loader:** OFF
     - **Web Analytics (auto-injected RUM beacon):** OFF
4. **Cloudflare R2 Storage (10 GB Always Free, $0 Egress — Required in Production):**
   - Create app bucket: `dmosengineering-assets`.
   - Attach a 1-click Custom Domain to `dmosengineering-assets`, e.g. `media.dmosengineering.com` -> use as `R2_PUBLIC_MEDIA_URL=https://media.dmosengineering.com`.
   - **Important Security Rule (Keep `documents/*` Private!):** In Cloudflare Dashboard -> Security -> WAF -> Custom Rules, add 1 free rule so `media.dmosengineering.com` can **only** serve `/media/*` (technical documents must go through `/api/downloads/[id]`):
     - Expression: `(http.host eq "media.dmosengineering.com" and not starts_with(http.request.uri.path, "/media/"))`
     - Action: **Block**
   - Create a **second completely private bucket** (`dmosengineering-backups`, **no** public domain) for daily encrypted DB backups with a **30-day lifecycle expiration rule** on prefix `backups/db/`.
   - Create an R2 API Token with **Object Read & Write** scoped strictly to `dmosengineering-assets` (and a separate backup token for `dmosengineering-backups`).

5. **Free Custom Emails (`sales@dmosengineering.com` & `support@dmosengineering.com`):**
   - **Option 1 — $0 Forwarding + Transactional SMTP (Fastest on Cloudflare):**
     - **Inbound (Receive):** In Cloudflare Dashboard -> **Email -> Email Routing**, enable Email Routing (auto-adds MX & SPF records) and create two Custom Addresses:
       - `sales@dmosengineering.com` -> forward to your sales Gmail/inbox
       - `support@dmosengineering.com` -> forward to your technical support Gmail/inbox
     - **Outbound (App Inquiry Alerts & Replies):** Create a free **Brevo** (300 emails/day) or **Resend** (3,000 emails/month) account, authenticate `dmosengineering.com` (add DKIM + SPF + DMARC `v=DMARC1; p=quarantine; rua=mailto:support@dmosengineering.com` in Cloudflare DNS), and set `SMTP_*` + `SMTP_FROM_ADDRESS=noreply@dmosengineering.com` in `/etc/dmosengineering/.env`.
   - **Option 2 — $0 Full Dedicated Webmail Mailboxes (Zoho Mail Forever Free):**
     - Supports up to **5 real mailboxes** (5 GB each) on `dmosengineering.com` (`sales@`, `support@`, `noreply@`) with full webmail + SMTP/IMAP via Cloudflare MX/SPF/DKIM records *(note: do not enable Cloudflare Email Routing simultaneously with Zoho MX records — pick one MX provider)*.
   - **App Auto-Routing:** Once configured, `/contact` automatically routes **Technical Question** submissions to `support@dmosengineering.com` and **Quote / OEM / General** submissions to `sales@dmosengineering.com` (customizable in `/admin/system/settings`).

---

## 5. Production Environment File (`/etc/dmosengineering/.env`)
Generate random 32-byte secrets:
```bash
openssl rand -hex 32  # SESSION_SECRET
openssl rand -hex 32  # CSRF_PUBLIC_SECRET
```
Create `/etc/dmosengineering/.env` (`sudo chown root:dmosapp /etc/dmosengineering/.env && sudo chmod 640 /etc/dmosengineering/.env`) using `.env.example`:
- `NODE_ENV=production`
- `HOST=127.0.0.1`
- `PORT=4321`
- `TRUST_PROXY=true`
- `PUBLIC_SITE_URL=https://dmosengineering.com`
- `STORAGE_DRIVER=r2`
- `DATABASE_URL=postgresql://dmos_app:<STRONG_PASSWORD>@127.0.0.1:5432/dmosengineering`
- `SESSION_SECRET`, `CSRF_PUBLIC_SECRET`
- `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME=dmosengineering-assets`, `R2_PUBLIC_MEDIA_URL=https://media.dmosengineering.com`
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM_ADDRESS=noreply@dmosengineering.com`, `INQUIRY_DEFAULT_RECIPIENT=sales@dmosengineering.com`
- `SEED_ADMIN_EMAIL=admin@dmosengineering.com`, `SEED_ADMIN_PASSWORD=<MIN_12_CHARS_FOR_INITIAL_SEED>`

---

## 6. Deploy Application, Migrate & Seed

### Option A (Recommended for Low-RAM 2 GB VPS): Local Build + `rsync` + `npm ci --omit=dev`
Avoids compile-time RAM spikes on your VPS and keeps `node_modules` minimal (no `vitest`, `tailwindcss`, `pglite`, or `typescript` on the server).

**1. Build locally and sync runtime artifacts to the VPS:**
```bash
npm run build

rsync -avz --delete dist/ user@VPS_IP:/tmp/dmos-deploy/dist/
rsync -avz package.json package-lock.json user@VPS_IP:/tmp/dmos-deploy/
rsync -avz --delete drizzle/ user@VPS_IP:/tmp/dmos-deploy/drizzle/
rsync -avz --delete src/db/ user@VPS_IP:/tmp/dmos-deploy/src/db/
rsync -avz --relative src/lib/auth/password.ts user@VPS_IP:/tmp/dmos-deploy/
rsync -avz --delete deploy/ user@VPS_IP:/tmp/dmos-deploy/deploy/
```

**2. On the VPS — install production dependencies (builds native `sharp` for VPS CPU), migrate & seed:**
```bash
sudo rsync -a --delete /tmp/dmos-deploy/ /var/www/dmosengineering/
rm -rf /tmp/dmos-deploy
sudo chown -R dmosapp:dmosapp /var/www/dmosengineering

sudo -u dmosapp bash -c '
  export HOME=/tmp
  export NPM_CONFIG_CACHE=/tmp/dmos-npm-cache
  cd /var/www/dmosengineering
  npm ci --omit=dev --no-audit --no-fund
  node --env-file=/etc/dmosengineering/.env src/db/migrate.ts
  node --env-file=/etc/dmosengineering/.env src/db/seed.ts
'
sudo rm -rf /tmp/dmos-npm-cache
```
*(For routine code updates when `package-lock.json` and DB schema haven't changed, simply run `npm run build`, sync `dist/`, and `sudo systemctl restart dmosengineering.service`.)*

### Option B (Alternative): `git clone` & Build Directly on the VPS
Ensure 2 GB swap (Step 1c) is active before running `npm run build`:
```bash
sudo -u dmosapp git clone https://github.com/dediks/dmosengineering.git /var/www/dmosengineering
sudo -u dmosapp bash -c '
  export HOME=/tmp
  export NPM_CONFIG_CACHE=/tmp/dmos-npm-cache
  cd /var/www/dmosengineering
  npm ci --no-audit --no-fund
  npm run build
  node --env-file=/etc/dmosengineering/.env src/db/migrate.ts
  node --env-file=/etc/dmosengineering/.env src/db/seed.ts
'
sudo rm -rf /tmp/dmos-npm-cache
```
Remove `SEED_*_PASSWORD` variables from `/etc/dmosengineering/.env` immediately after the initial seed succeeds.

---

## 7. Enable `systemd` Service & Manual Nginx Vhost
The `systemd` unit caps memory (`MemoryHigh=384M`, `MemoryMax=512M`) and CPU (`CPUQuota=100%`) so PostgreSQL stays protected:
```bash
sudo cp /var/www/dmosengineering/deploy/systemd/dmosengineering.service /etc/systemd/system/dmosengineering.service
sudo systemctl daemon-reload
sudo systemctl enable --now dmosengineering.service
sudo systemctl status dmosengineering.service
```

Install the Cloudflare Real-IP snippet and Nginx server block (pre-configured for `dmosengineering.com`):
```bash
sudo cp /var/www/dmosengineering/deploy/nginx/cloudflare-real-ip.conf /etc/nginx/snippets/cloudflare-real-ip.conf
sudo cp /var/www/dmosengineering/deploy/nginx/dmosengineering.conf /etc/nginx/sites-available/dmosengineering.conf
sudo nano /etc/nginx/sites-available/dmosengineering.conf
# On a fresh Ubuntu VPS, disable the default placeholder site:
sudo rm -f /etc/nginx/sites-enabled/default
sudo ln -sf /etc/nginx/sites-available/dmosengineering.conf /etc/nginx/sites-enabled/dmosengineering.conf
sudo nginx -t && sudo systemctl reload nginx
```

Verify locally on the VPS before checking in the browser:
```bash
curl -sI http://127.0.0.1:4321/ | head -n 10
```

---

## 8. Daily Encrypted DB Backups to Private Cloudflare R2 Bucket
1. Create `/etc/dmosengineering/backup.env` (`chmod 600`, pointing `R2_BUCKET_NAME=dmosengineering-backups`) and `/etc/dmosengineering/backup.passphrase` (`chmod 600`).
2. Install AWS CLI (`sudo snap install aws-cli --classic` on Ubuntu 24.04), install script, and schedule cron:
```bash
sudo install -m 750 /var/www/dmosengineering/deploy/scripts/backup-db-to-r2.sh /usr/local/bin/backup-db-to-r2.sh
# Cron entry (02:15 UTC daily):
15 2 * * * set -a && . /etc/dmosengineering/backup.env && set +a && /usr/local/bin/backup-db-to-r2.sh >> /var/log/dmos-backup.log 2>&1
```
3. **Restore drill (verify quarterly):**
```bash
openssl enc -d -aes-256-cbc -pbkdf2 -in dump.sql.gz.enc -pass file:/etc/dmosengineering/backup.passphrase | gunzip | psql "$RESTORE_DATABASE_URL"
```

---

## 9. Maintenance Mode Operations (2 Layers)

### Layer 1 — App-Level Maintenance Mode with Stakeholder Preview Key (Day-to-Day / Pre-Launch)
Managed directly in **`/admin/system/settings`** (`super_admin` only):
- Toggle Maintenance Mode ON/OFF with an Impact Confirmation Modal (recorded in Audit Logs).
- Public visitors & public APIs receive **HTTP 503** + `Retry-After` + `X-Robots-Tag: noindex, nofollow`.
- `/admin/*` stays fully accessible, and authenticated admins automatically preview the public site.
- Generate or set a **Preview Access Key** (Argon2id hashed in DB, never passed in URLs). Invited stakeholders enter the key in the `POST` form on the 503 screen (CSRF-protected, rate-limited 5 attempts / 15 min) to receive a 12-hour signed `HttpOnly` bypass cookie. Rotating or revoking the key invalidates all active preview cookies immediately.
- Unlocked preview responses automatically emit `Cache-Control: private, no-store` so Cloudflare never caches them for anonymous visitors.

### Layer 2 — Emergency Nginx Flag (When Stopping Node or PostgreSQL)
Works even if `dmosengineering.service` or `postgresql.service` is stopped:
```bash
# Enable static Nginx HTTP 503 page
sudo -u dmosapp touch /var/www/dmosengineering/maintenance.on

# Disable and resume normal traffic
sudo -u dmosapp rm -f /var/www/dmosengineering/maintenance.on
```
