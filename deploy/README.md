# DMO Engineering — Shared VPS Deployment Runbook (Manual Nginx + systemd + Existing PostgreSQL + Cloudflare)

Tailored for a **2 GB RAM / 2 vCPU Ubuntu/Debian VPS** that already hosts existing **Laravel + manual Nginx + native `systemd` PostgreSQL** apps, fronted by **Cloudflare (DNS Proxy, Origin SSL, and R2 Free Tier)**.

---

## 1. Pre-Flight Checks on the Shared VPS (Read-Only)

Run these first without modifying your existing services:

```bash
free -h && swapon --show          # Verify free RAM & confirm swap exists (recommended: 2 GB swap)
psql --version                    # Must be PostgreSQL 13+ (for built-in gen_random_uuid())
node -v                           # App requires Node.js >= 24.7 (native crypto.argon2)
ss -tlnp | grep -E ':4321|:5432'  # Confirm 5432 is PostgreSQL and 4321 is free
```

### 1a. Add 2 GB Swap (If `swapon --show` is empty)
Strongly recommended on a 2 GB RAM VPS so `npm run build` never triggers the OOM killer against PostgreSQL or PHP-FPM:
```bash
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

### 1b. Isolated Node.js 24/26 (If Laravel Requires an Older Global Node)
If `/usr/bin/node` is Node 18/20/22 for your Laravel apps, **do not overwrite it** — install Node 24 LTS cleanly in `/opt/node24`:
```bash
NODE_VER="v24.13.0" # or latest Node 24/26 LTS (>= 24.7.0)
curl -fsSLO "https://nodejs.org/dist/${NODE_VER}/node-${NODE_VER}-linux-x64.tar.xz"
sudo mkdir -p /opt/node24
sudo tar -xJf "node-${NODE_VER}-linux-x64.tar.xz" -C /opt/node24 --strip-components=1
rm -f "node-${NODE_VER}-linux-x64.tar.xz"
/opt/node24/bin/node -v
```
Then point `ExecStart=/opt/node24/bin/node ...` in `deploy/systemd/dmoengineering.service` and prepend `PATH="/opt/node24/bin:$PATH"` when running `npm` commands below.

---

## 2. Create Dedicated Non-Root OS User & Directories
Isolated completely from `www-data` used by PHP-FPM/Laravel:
```bash
sudo adduser --system --group --no-create-home dmoapp
sudo mkdir -p /var/www/dmoengineering /etc/dmoengineering /var/lib/dmoengineering/storage /etc/ssl/cloudflare
sudo chown -R dmoapp:dmoapp /var/lib/dmoengineering /var/www/dmoengineering
sudo chown root:dmoapp /etc/dmoengineering
sudo chmod 750 /etc/dmoengineering
```

---

## 3. Create Isolated Role & Database on Existing PostgreSQL (`systemd`)
Reuses your running PostgreSQL engine (`127.0.0.1:5432`) with zero impact on Laravel databases:
```bash
sudo -u postgres psql <<'SQL'
CREATE ROLE dmo_app LOGIN PASSWORD 'REPLACE_WITH_STRONG_RANDOM_PASSWORD';
CREATE DATABASE dmoengineering OWNER dmo_app;
REVOKE ALL ON DATABASE dmoengineering FROM PUBLIC;
GRANT CONNECT ON DATABASE dmoengineering TO dmo_app;
\c dmoengineering
GRANT USAGE, CREATE ON SCHEMA public TO dmo_app;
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
     sudo nano /etc/ssl/cloudflare/dmoengineering.pem
     sudo nano /etc/ssl/cloudflare/dmoengineering.key
     sudo chmod 644 /etc/ssl/cloudflare/dmoengineering.pem
     sudo chmod 600 /etc/ssl/cloudflare/dmoengineering.key
     ```
   - *(Alternatively, keep using Certbot Let's Encrypt by switching the commented `ssl_certificate` lines in `dmoengineering.conf`.)*
3. **Disable Cloudflare Script-Injection Features (Important for Strict Nonce CSP):**
   - Our middleware sends a strict per-request nonce `Content-Security-Policy` (`script-src 'self' 'nonce-...'`).
   - Turn **OFF** the following in Cloudflare Dashboard so injected scripts are not blocked:
     - **Scrape Shield -> Email Address Obfuscation:** OFF
     - **Speed -> Optimization -> Rocket Loader:** OFF
     - **Web Analytics (auto-injected RUM beacon):** OFF
4. **Cloudflare R2 Storage (10 GB Always Free, $0 Egress):**
   - Create app bucket: `dmoengineering-assets`.
   - Attach a 1-click Custom Domain to `dmoengineering-assets`, e.g. `media.dmosengineering.com` -> use as `R2_PUBLIC_MEDIA_URL=https://media.dmosengineering.com`.
   - **Important Security Rule (Keep `documents/*` Private!):** In Cloudflare Dashboard -> Security -> WAF -> Custom Rules, add 1 free rule so `media.dmosengineering.com` can **only** serve `/media/*` (technical documents must go through `/api/downloads/[id]`):
     - Expression: `(http.host eq "media.dmosengineering.com" and not starts_with(http.request.uri.path, "/media/"))`
     - Action: **Block**
   - Create a **second completely private bucket** (`dmoengineering-backups`, **no** public domain) for daily encrypted DB backups with a **30-day lifecycle expiration rule** on prefix `backups/db/`.
   - Create an R2 API Token with **Object Read & Write** scoped strictly to `dmoengineering-assets` (and a separate backup token for `dmoengineering-backups`).

5. **Free Custom Emails (`sales@dmosengineering.com` & `support@dmosengineering.com`):**
   - **Option 1 — $0 Forwarding + Transactional SMTP (Fastest on Cloudflare):**
     - **Inbound (Receive):** In Cloudflare Dashboard -> **Email -> Email Routing**, enable Email Routing (auto-adds MX & SPF records) and create two Custom Addresses:
       - `sales@dmosengineering.com` -> forward to your sales Gmail/inbox
       - `support@dmosengineering.com` -> forward to your technical support Gmail/inbox
     - **Outbound (App Inquiry Alerts & Replies):** Create a free **Brevo** (300 emails/day) or **Resend** (3,000 emails/month) account, authenticate `dmosengineering.com` (add DKIM + SPF + DMARC `v=DMARC1; p=quarantine; rua=mailto:support@dmosengineering.com` in Cloudflare DNS), and set `SMTP_*` + `SMTP_FROM_ADDRESS=noreply@dmosengineering.com` in `/etc/dmoengineering/.env`.
   - **Option 2 — $0 Full Dedicated Webmail Mailboxes (Zoho Mail Forever Free):**
     - Supports up to **5 real mailboxes** (5 GB each) on `dmosengineering.com` (`sales@`, `support@`, `noreply@`) with full webmail + SMTP/IMAP via Cloudflare MX/SPF/DKIM records *(note: do not enable Cloudflare Email Routing simultaneously with Zoho MX records — pick one MX provider)*.
   - **App Auto-Routing:** Once configured, `/contact` automatically routes **Technical Question** submissions to `support@dmosengineering.com` and **Quote / OEM / General** submissions to `sales@dmosengineering.com` (customizable in `/admin/system/settings`).

---

## 5. Production Environment File (`/etc/dmoengineering/.env`)
Generate random 32-byte secrets:
```bash
openssl rand -hex 32  # SESSION_SECRET
openssl rand -hex 32  # CSRF_PUBLIC_SECRET
```
Create `/etc/dmoengineering/.env` (`sudo chown root:dmoapp /etc/dmoengineering/.env && sudo chmod 640 /etc/dmoengineering/.env`) using `.env.example`:
- `NODE_ENV=production`
- `HOST=127.0.0.1`
- `PORT=4321`
- `TRUST_PROXY=true`
- `PUBLIC_SITE_URL=https://dmosengineering.com`
- `STORAGE_DRIVER=r2`
- `DATABASE_URL=postgresql://dmo_app:<STRONG_PASSWORD>@127.0.0.1:5432/dmoengineering`
- `SESSION_SECRET`, `CSRF_PUBLIC_SECRET`
- `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME=dmoengineering-assets`, `R2_PUBLIC_MEDIA_URL=https://media.dmosengineering.com`
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM_ADDRESS=noreply@dmosengineering.com`, `INQUIRY_DEFAULT_RECIPIENT=sales@dmosengineering.com`

---

## 6. Deploy Application, Migrate & Seed

### Option A (Recommended for 2 GB Shared VPS): Local Build + `rsync` + `npm ci --omit=dev`
Avoids compile-time RAM spikes on your VPS so co-hosted Laravel apps and PostgreSQL are never impacted, and keeps `node_modules` minimal (no `vitest`, `tailwindcss`, `pglite`, or `typescript` on the server).

**1. Build locally and sync runtime artifacts to the VPS:**
```bash
npm run build

rsync -avz --delete dist/ user@VPS_IP:/var/www/dmoengineering/dist/
rsync -avz package.json package-lock.json user@VPS_IP:/var/www/dmoengineering/
rsync -avz --delete drizzle/ user@VPS_IP:/var/www/dmoengineering/drizzle/
rsync -avz --delete src/db/ user@VPS_IP:/var/www/dmoengineering/src/db/
rsync -avz --relative src/lib/auth/password.ts user@VPS_IP:/var/www/dmoengineering/
rsync -avz --delete deploy/ user@VPS_IP:/var/www/dmoengineering/deploy/
```

**2. On the VPS — install production dependencies (builds native `sharp` for VPS CPU), migrate & seed:**
```bash
cd /var/www/dmoengineering
# Prefix PATH="/opt/node24/bin:$PATH" if using isolated Node 24
npm ci --omit=dev

set -a && source /etc/dmoengineering/.env && set +a
npm run db:migrate
npm run db:seed
```
*(For routine code updates when `package-lock.json` and DB schema haven't changed, simply run `npm run build`, `rsync -avz --delete dist/ ...`, and `sudo systemctl restart dmoengineering.service`.)*

### Option B (Alternative): `git clone` & Build Directly on the VPS
Ensure 2 GB swap (Step 1a) is active before running `npm run build`:
```bash
cd /var/www/dmoengineering
git clone https://github.com/dediks/dmosengineering.git .

# Prefix PATH="/opt/node24/bin:$PATH" if using isolated Node 24
npm ci
npm run build

set -a && source /etc/dmoengineering/.env && set +a
npm run db:migrate
npm run db:seed
```
Remove `SEED_*_PASSWORD` variables from `/etc/dmoengineering/.env` immediately after the initial seed succeeds.

---

## 7. Enable `systemd` Service & Manual Nginx Vhost
The `systemd` unit caps memory (`MemoryHigh=384M`, `MemoryMax=512M`) and CPU (`CPUQuota=100%`) so your 2 Laravel apps and PostgreSQL stay protected:
```bash
sudo cp deploy/systemd/dmoengineering.service /etc/systemd/system/dmoengineering.service
# If using isolated Node 24, update ExecStart to /opt/node24/bin/node first:
# sudo nano /etc/systemd/system/dmoengineering.service
sudo systemctl daemon-reload
sudo systemctl enable --now dmoengineering.service
sudo systemctl status dmoengineering.service
```

Install the Cloudflare Real-IP snippet and isolated Nginx server block (already pre-configured for `dmosengineering.com`):
```bash
sudo cp deploy/nginx/cloudflare-real-ip.conf /etc/nginx/snippets/cloudflare-real-ip.conf
sudo cp deploy/nginx/dmoengineering.conf /etc/nginx/sites-available/dmoengineering.conf
sudo nano /etc/nginx/sites-available/dmoengineering.conf
sudo ln -sf /etc/nginx/sites-available/dmoengineering.conf /etc/nginx/sites-enabled/dmoengineering.conf
sudo nginx -t && sudo systemctl reload nginx
```

Verify locally on the VPS before checking in the browser:
```bash
curl -sI http://127.0.0.1:4321/ | head -n 10
```

---

## 8. Daily Encrypted DB Backups to Private Cloudflare R2 Bucket
1. Create `/etc/dmoengineering/backup.env` (`chmod 600`, pointing `R2_BUCKET_NAME=dmoengineering-backups`) and `/etc/dmoengineering/backup.passphrase` (`chmod 600`).
2. Install script & cron (backs up **only** the `dmoengineering` database):
```bash
sudo install -m 750 deploy/scripts/backup-db-to-r2.sh /usr/local/bin/backup-db-to-r2.sh
# Cron entry (02:15 UTC daily):
15 2 * * * set -a && . /etc/dmoengineering/backup.env && set +a && /usr/local/bin/backup-db-to-r2.sh >> /var/log/dmo-backup.log 2>&1
```
3. **Restore drill (verify quarterly):**
```bash
openssl enc -d -aes-256-cbc -pbkdf2 -in dump.sql.gz.enc -pass file:/etc/dmoengineering/backup.passphrase | gunzip | psql "$RESTORE_DATABASE_URL"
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
Works even if `dmoengineering.service` or `postgresql.service` is stopped:
```bash
# Enable static Nginx HTTP 503 page
touch /var/www/dmoengineering/maintenance.on

# Disable and resume normal traffic
rm -f /var/www/dmoengineering/maintenance.on
```

