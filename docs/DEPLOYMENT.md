# Dokumentasi Arsitektur & Hasil Deployment Produksi — DMOS Engineering

Dokumen ini mencatat arsitektur deployment produksi **DMOS Engineering** (`https://dmosengineering.com`) pada VPS Ubuntu (koeksistensi dengan website lain di satu server), alasan keputusan keamanan infrastruktur, pembagian user/role, serta SOP operasional harian.

> **Catatan Keamanan Repositori:** Dokumen ini **tidak pernah** menyimpan password, secret key, token API, maupun alamat IP publik origin VPS secara literal agar proteksi proxy/WAF Cloudflare tidak dapat di-*bypass*.

---

## 1. Topologi Trafik & Jaringan Produksi

```text
Pengunjung (HTTPS)
   │
   ▼
Cloudflare Edge (DNS Proxied / Orange Cloud, Universal SSL, WAF, R2 CDN media.dmosengineering.com)
   │  (TLS 1.2/1.3 — Mode: Full Strict menggunakan Cloudflare Origin Certificate)
   ▼
Firewall Lapis 1: Cloud Firewall Provider VPS (Hanya buka TCP 22, 80, 443)
   │
   ▼
Firewall Lapis 2: Ubuntu UFW (OpenSSH & Nginx Full)
   │
   ▼
Nginx Reverse Proxy (0.0.0.0:443 / [::]:443 — Vhost: dmosengineering.conf)
   ├── Static Assets (/_astro/*, /fonts/*, /images/*) ──► Disajikan langsung dari /var/www/dmosengineering/dist/client/
   └── SSR, Astro Actions, & API (/...)               ──► Proxy HTTP ke 127.0.0.1:4321
                                                               │
                                                               ▼
                                              systemd: dmosengineering.service (User: dmosapp)
                                              Node.js >= 24.7 LTS (127.0.0.1:4321)
                                                 ├── Env: /etc/dmosengineering/.env (root:dmosapp, 0640)
                                                 ├── DB : PostgreSQL 127.0.0.1:5432 (DB: dmosengineering, User: dmos_app)
                                                 └── Obj: Cloudflare R2 Bucket (dmosengineering-assets)
```

---

## 2. Inventaris User, Database, & Struktur Direktori

Pemisahan hak akses (*Principle of Least Privilege*) diterapkan di setiap lapisan agar aplikasi DMOS Engineering terisolasi penuh dari sistem operasi utama dan dari website lain yang berjalan di VPS yang sama:

| Komponen | Nama / Lokasi | Kepemilikan & Izin | Fungsi & Alasan Desain |
| :--- | :--- | :--- | :--- |
| **OS Service User** | `dmosapp` | `--system --group --no-create-home` | Menjalankan proses Node.js tanpa shell login interaktif, tanpa folder `/home`, dan tanpa akses `sudo`. |
| **Direktori Aplikasi** | `/var/www/dmosengineering` | `dmosapp:dmosapp` (`0755`) | Menyimpan hasil clone repositori, `node_modules/`, dan bundle produksi `dist/`. |
| **Direktori Konfigurasi** | `/etc/dmosengineering` | `root:dmosapp` (`0750`) | Menyimpan konfigurasi rahasia host produksi di luar pohon direktori `/var/www/`. |
| **File Environment** | `/etc/dmosengineering/.env` | `root:dmosapp` (`0640`) | Hanya dapat **dibaca** oleh grup `dmosapp` dan hanya dapat **diubah** oleh `root`. |
| **Scratch Storage** | `/var/lib/dmosengineering/storage` | `dmosapp:dmosapp` (`0750`) | Satu-satunya path *read-write* yang diizinkan oleh sandbox `ProtectSystem=strict` pada `systemd`. |
| **Sertifikat Origin SSL** | `/etc/ssl/cloudflare/dmosengineering.{pem,key}` | `root:root` (`0644` / `0600`) | Sertifikat Cloudflare Origin CA (15 tahun), terpisah dari `/etc/letsencrypt/` milik website lain. |
| **PostgreSQL Role** | `dmos_app` | Login non-superuser | Hanya memiliki hak `CONNECT` ke DB `dmosengineering` dan `USAGE, CREATE` pada schema `public`. |
| **PostgreSQL Database** | `dmosengineering` (`127.0.0.1:5432`) | Owner: `dmos_app` | Hak akses `PUBLIC` dicabut (`REVOKE ALL`); hanya mendengarkan koneksi lokal `127.0.0.1`. |
| **Systemd Unit** | `/etc/systemd/system/dmosengineering.service` | `root:root` (`0644`) | Mengelola auto-start, auto-restart, pembatasan RAM/CPU, dan *process hardening* Node.js. |
| **Nginx Vhost** | `/etc/nginx/sites-available/dmosengineering.conf` | `root:root` (`0644`) | Terminasi TLS Cloudflare, pemulihan IP asli pengunjung, cache aset statis, & reverse proxy ke `:4321`. |
| **Cloudflare R2 Bucket** | `dmosengineering-assets` | API Token khusus bucket | Menyimpan gambar WebP (`media/<uuid>.webp`) & dokumen teknis privat (`documents/<uuid>.<ext>`). |

### Kenapa Tidak Memakai User OS `root` atau `www-data`?
1. **Bukan `root`:** Jika pernah terjadi kerentanan pada dependensi pihak ketiga, proses aplikasi terkunci sebagai user tanpa hak istimewa (`NoNewPrivileges=true`, `CapabilityBoundingSet=` kosong, `ProtectSystem=strict`, `ProtectHome=true`).
2. **Bukan `www-data`:** Website lain di VPS (misalnya PHP-FPM / WordPress / Laravel) umumnya berjalan sebagai `www-data`. Dengan user khusus `dmosapp`, proses website lain tidak dapat membaca memori, proses, maupun file `/etc/dmosengineering/.env` milik DMOS Engineering, dan sebaliknya.

### Kenapa Tidak Memakai User Database `postgres`?
- Role `postgres` adalah *superuser* yang mampu mengakses atau menghapus seluruh database milik website lain di VPS yang sama serta mengeksekusi perintah level OS (`COPY ... PROGRAM`).
- Kode aplikasi ([src/db/index.ts](../src/db/index.ts)) secara otomatis **menolak startup** pada `NODE_ENV=production` apabila `DATABASE_URL` menggunakan akun `postgres`, `root`, `admin`, atau `superuser`.

### Pembagian Role Pengguna CMS (`/admin`)
Di dalam tabel aplikasi `users` (password di-hash dengan **Argon2id**), akses dibagi menjadi 3 role:
- **`super_admin`:** Akses penuh ke seluruh modul, manajemen akun pengguna (`/admin/system/users`), pengaturan situs & Maintenance Mode (`/admin/system/settings`), serta Audit Logs (`/admin/system/audit-logs`).
- **`editor`:** Mengelola katalog produk, kategori, grup spesifikasi, pustaka media, dokumen teknis, halaman solusi, artikel insights, dan halaman kebijakan.
- **`sales`:** Mengelola daftar inquiry B2B masuk (`/admin/sales/inquiries`) beserta perubahan status & catatan tindak lanjut internal.

---

## 3. Kenapa File `.env` Diletakkan di `/etc/dmosengineering/.env` (Bukan di Folder Proyek)?

Meletakkan `.env` produksi di `/etc/dmosengineering/.env` — terpisah dari `/var/www/dmosengineering/` — adalah praktik keamanan berlapis (*Defense-in-Depth*) dengan 5 alasan utama:

1. **Mustahil Bocor Lewat Misconfig Web Server (`/var/www/`):**
   Seluruh file aplikasi berada di bawah `/var/www/dmosengineering`. Apabila suatu saat terjadi kesalahan konfigurasi directive `root` atau `alias` di Nginx, file yang tidak berada di pohon `/var/www/` secara fisik tidak mungkin ikut tersajikan ke publik.
2. **Proteksi *Read-Only* terhadap Proses Aplikasi Sendiri (`root:dmosapp` + `0640`):**
   Folder proyek dimiliki oleh `dmosapp`, tetapi `/etc/dmosengineering/.env` dimiliki oleh `root` dengan grup `dmosapp` (`chmod 640`). Artinya aplikasi **hanya bisa membaca** konfigurasi, namun **tidak pernah bisa memodifikasi atau menimpa** file `.env` meskipun proses aplikasi disusupi (diperkuat lagi oleh `ProtectSystem=strict` di `systemd` yang membuat seluruh `/etc` berstatus *read-only* bagi proses Node.js).
3. **Kebal terhadap Operasi Git & Sinkronisasi Deploy (`git reset --hard` / `git clean` / `rsync --delete`):**
   Pembaruan kode produksi sering memakai `git reset --hard origin/main` atau `rsync --delete`. Menaruh `.env` di `/etc/dmosengineering/` menjamin kredensial produksi tidak pernah terhapus, tertimpa, atau memicu konflik saat update kode.
4. **Sesuai Standar Linux Filesystem Hierarchy Standard (FHS) & `systemd`:**
   Di Ubuntu/Debian, `/etc/<service>/` adalah direktori standar sistem untuk konfigurasi layanan yang dimuat langsung oleh `systemd` melalui `EnvironmentFile=/etc/dmosengineering/.env` sebelum proses `ExecStart` dijalankan.
5. **Bebas Risiko Bocor ke Bundle Client Saat Build (`npm run build`):**
   Ketika `npm run build` dijalankan di `/var/www/dmosengineering`, tidak ada file `.env` produksi di dalam direktori kerja bundler Vite/Astro, sehingga mencegah risiko variabel rahasia ikut terkompilasi secara statis ke artefak build.

> **Catatan tentang pesan `.env not found. Continuing without it.` saat menjalankan script `npm run db:*`:**
> Script di `package.json` menggunakan `--env-file-if-exists=.env` untuk kenyamanan *local development*. Di VPS produksi, file `.env` memang tidak ada di folder proyek — pada saat runtime variabel dimuat otomatis oleh `systemd` (`EnvironmentFile=/etc/dmosengineering/.env`), sedangkan saat menjalankan migrasi CLI secara manual kita menunjuk eksplisit ke `--env-file=/etc/dmosengineering/.env`.

---

## 4. Koeksistensi dengan Website Lain (Cloudflare SSL + Certbot & Firewall 2 Lapis)

### 4.1 Cloudflare Origin SSL Berdampingan dengan Certbot Let's Encrypt
VPS ini juga melayani website lain yang menggunakan sertifikat **Certbot Let's Encrypt**. Keduanya berjalan berdampingan di port `443` tanpa bentrok karena:
- **TLS SNI (*Server Name Indication*):** Nginx memilih sertifikat berdasarkan `server_name`. Website lain membaca `/etc/letsencrypt/live/<domain>/...` (diperbarui otomatis oleh `certbot.timer`), sedangkan `dmosengineering.com` membaca `/etc/ssl/cloudflare/dmosengineering.pem` (masa aktif 15 tahun).
- **Isolasi Real-IP & SSL Session Cache:** `include /etc/nginx/snippets/cloudflare-real-ip.conf;` dan `ssl_session_cache shared:dmos_SSL:10m;` hanya dideklarasikan di dalam blok `server` `dmosengineering.com` sehingga tidak memengaruhi vhost website lain.
- **Pengaturan Cloudflare Per-Zone:** Mode **SSL/TLS -> Full (strict)** di Cloudflare berlaku spesifik per-domain (*per-zone*). Untuk `dmosengineering.com`, record DNS `A` (`@` dan `www`) **wajib berstatus Proxied (Orange Cloud)** dan tidak boleh memiliki record `AAAA` (IPv6) kosong/tidak aktif agar tidak memicu *Error 522*.

### 4.2 Firewall 2 Lapis (Cloud Firewall + UFW)
Pada VPS Cloud (seperti Tencent Cloud Lighthouse), trafik masuk melewati **dua firewall independen**:
1. **Cloud Firewall (Panel Web Provider VPS):** Wajib mengizinkan `TCP 80` (HTTP) dan `TCP 443` (HTTPS) dari `0.0.0.0/0` (jika hanya dibuka di UFW Ubuntu namun tertutup di panel Cloud Firewall, Cloudflare akan menampilkan *Error 522 Connection timed out*).
2. **UFW (Di Dalam Ubuntu):** Hanya mengizinkan `OpenSSH` dan `Nginx Full`. Port aplikasi `4321` dan PostgreSQL `5432` **tidak dibuka** di firewall mana pun dan hanya *listen* di `127.0.0.1`.

### 4.3 Pembatasan Memori & CPU (`systemd` + `sharp`)
Agar DMOS Engineering tidak pernah mengganggu performa PostgreSQL maupun 3 website lain di VPS yang sama:
- Unit `dmosengineering.service` membatasi heap V8 (`--max-old-space-size=384`), batas RAM cgroup (`MemoryHigh=384M`, `MemoryMax=512M`), dan kuota CPU (`CPUQuota=100%`).
- Pipeline pemrosesan gambar `sharp` dikunci pada `sharp.concurrency(1)`, `sharp.cache(false)`, dan `limitInputPixels: 64_000_000`.

---

## 5. SOP Operasional & Update Aplikasi di VPS

### 5.1 Cara Deploy Pembaruan Kode Berikutnya
Setelah perubahan di komputer lokal di-*commit* dan di-*push* ke `origin/main`:

```bash
# 1. Tarik kode terbaru, install dependency, dan build bundle produksi
#    (HOME & NPM_CONFIG_CACHE diarahkan ke /tmp karena dmosapp dibuat dengan --no-create-home)
sudo -u dmosapp bash -c '
  export HOME=/tmp
  export NPM_CONFIG_CACHE=/tmp/dmos-npm-cache
  cd /var/www/dmosengineering
  git fetch origin && git reset --hard origin/main
  npm ci --no-audit --no-fund
  npm run build
'
sudo rm -rf /tmp/dmos-npm-cache

# 2. Jalankan migrasi database (aman dijalankan setiap rilis; otomatis skip jika tidak ada migrasi baru)
sudo -u dmosapp bash -c '
  cd /var/www/dmosengineering
  node --env-file=/etc/dmosengineering/.env src/db/migrate.ts
'

# 3. Restart service aplikasi
sudo systemctl restart dmosengineering.service
sudo systemctl status dmosengineering.service
```

### 5.2 Pemantauan Log & Status Layanan
```bash
# Log aplikasi Node.js secara real-time (journald)
sudo journalctl -u dmosengineering.service -f

# File log harian bergaya Laravel (rotasi otomatis & retensi default 14 hari via LOG_DAILY_DAYS)
# Lokasi default produksi: /var/lib/dmosengineering/storage/logs/app-YYYY-MM-DD.log
sudo tail -n 100 /var/lib/dmosengineering/storage/logs/app-$(date +%F).log

# Tes respons lokal Node.js & Nginx HTTPS
curl -sI http://127.0.0.1:4321/ | head -n 10
curl -kI --resolve dmosengineering.com:443:127.0.0.1 https://dmosengineering.com/ | head -n 12
```

### 5.3 Pengelolaan Maintenance Mode (2 Lapis)
1. **Maintenance Harian / Pre-Launch (Dengan Preview Access Key):**
   - Login sebagai `super_admin` ke **`https://dmosengineering.com/admin/system/settings`**.
   - Aktifkan Maintenance Mode dan buat **Preview Access Key** bila ingin memberi akses pratinjau ke tim internal tanpa membuka situs ke publik (pengunjung umum menerima HTTP `503` + `noindex`).
2. **Maintenance Darurat Level Nginx (Saat Mematikan Node.js atau Upgrade PostgreSQL):**
   - Aktifkan halaman statis 503: `sudo -u dmosapp touch /var/www/dmosengineering/maintenance.on`
   - Kembali online normal: `sudo -u dmosapp rm -f /var/www/dmosengineering/maintenance.on`
