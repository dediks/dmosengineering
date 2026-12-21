# DMO Engineering — VPS Deployment Runbook (Nginx + systemd + PostgreSQL + Cloudflare R2)

## 1. Prerequisites
- Ubuntu/Debian Linux VPS (1–2 GB RAM sufficient; `sharp` is locked to `concurrency(1)`, `cache(false)`).
- Node.js 24/26 LTS (native Argon2id support via `crypto.argon2`).
- PostgreSQL 16+ bound to `127.0.0.1:5432`.
- Nginx + Certbot (`python3-certbot-nginx`).
- Cloudflare R2 bucket (`dmoengineering-assets`) with public CDN custom domain for `media/*` **only** (keep `documents/*` and `backups/db/*` private!).

## 2. Create Dedicated Non-Root Users & Directories
```bash
sudo adduser --system --group --no-create-home dmoapp
sudo mkdir -p /var/www/dmoengineering /etc/dmoengineering /var/lib/dmoengineering/storage
sudo chown -R dmoapp:dmoapp /var/lib/dmoengineering
sudo chmod 750 /etc/dmoengineering
```

## 3. Configure Least-Privilege PostgreSQL Role
```sql
CREATE ROLE dmo_app LOGIN PASSWORD 'REPLACE_WITH_STRONG_RANDOM_PASSWORD';
CREATE DATABASE dmoengineering OWNER dmo_app;
\c dmoengineering
GRANT CONNECT ON DATABASE dmoengineering TO dmo_app;
GRANT USAGE, CREATE ON SCHEMA public TO dmo_app;
```

## 4. Environment File (`/etc/dmoengineering/.env`)
Generate secrets:
```bash
openssl rand -hex 32  # SESSION_SECRET
openssl rand -hex 32  # CSRF_PUBLIC_SECRET
```
Copy `.env.example` to `/etc/dmoengineering/.env`, `chmod 600 /etc/dmoengineering/.env`, and populate:
- `NODE_ENV=production`
- `HOST=127.0.0.1`
- `PORT=4321`
- `TRUST_PROXY=true`
- `PUBLIC_SITE_URL=https://dmoengineering.com`
- `STORAGE_DRIVER=r2`
- `DATABASE_URL=postgresql://dmo_app:<pass>@127.0.0.1:5432/dmoengineering`
- `SESSION_SECRET`, `CSRF_PUBLIC_SECRET`
- `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_PUBLIC_MEDIA_URL`
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM_ADDRESS`, `INQUIRY_DEFAULT_RECIPIENT`

## 5. Build, Migrate & Seed
```bash
cd /var/www/dmoengineering
npm ci
npm run build
set -a && source /etc/dmoengineering/.env && set +a
npm run db:migrate
npm run db:seed
```
Remember to rotate or remove `SEED_*_PASSWORD` variables from `.env` right after the first seed.

## 6. Enable systemd Service & Nginx Reverse Proxy
```bash
sudo cp deploy/systemd/dmoengineering.service /etc/systemd/system/dmoengineering.service
sudo systemctl daemon-reload
sudo systemctl enable --now dmoengineering.service
sudo systemctl status dmoengineering.service

sudo cp deploy/nginx/dmoengineering.conf /etc/nginx/sites-available/dmoengineering.conf
sudo ln -sf /etc/nginx/sites-available/dmoengineering.conf /etc/nginx/sites-enabled/dmoengineering.conf
sudo certbot --nginx -d dmoengineering.com -d www.dmoengineering.com
sudo nginx -t && sudo systemctl reload nginx
```

## 7. Daily Encrypted DB Backups to Cloudflare R2
1. Configure a lifecycle rule on `backups/db/` in Cloudflare R2 to expire objects after **30 days**.
2. Create `/etc/dmoengineering/backup.env` (`chmod 600`) and `/etc/dmoengineering/backup.passphrase` (`chmod 600`).
3. Install script & cron:
```bash
sudo install -m 750 deploy/scripts/backup-db-to-r2.sh /usr/local/bin/backup-db-to-r2.sh
# Cron entry (02:15 UTC daily):
15 2 * * * set -a && . /etc/dmoengineering/backup.env && set +a && /usr/local/bin/backup-db-to-r2.sh >> /var/log/dmo-backup.log 2>&1
```
4. **Restore drill (verify quarterly):**
```bash
openssl enc -d -aes-256-cbc -pbkdf2 -in dump.sql.gz.enc -pass file:/etc/dmoengineering/backup.passphrase | gunzip | psql "$RESTORE_DATABASE_URL"
```
