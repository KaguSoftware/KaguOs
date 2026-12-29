# Self-hosting runbook: Vercel + Supabase free tier to one VPS (Coolify)

Moving-day checklist for KaguOs (`kagu-os.vercel.app`, going to `os.kagusoftware.com`) and Kagu-website (`kagusoftware.com`).

**Status: nothing here has been executed yet.** This is the plan, written so it can be followed one step at a time.

## How to read this

- Audience: Parsa. Claude runs most commands while Parsa watches and learns.
- Every step has three parts: **what** we do, the **exact command or click**, and **why**.
- `<angle brackets>` are placeholders we fill in on the day. Never paste a real secret into this file; secrets live in a password manager.
- "check current docs" means the exact flag or label changes between versions and we must look it up rather than trust this page.
- Commands marked `[local]` run on the Windows machine (Git Bash). Commands marked `[server]` run over SSH on the VPS.
- Windows gotcha: the repo path contains `&` ("Kagu w&os"), which breaks `npm`/`npx` shims in PowerShell. Use Git Bash or call tools with `node node_modules/...`.

### Things already prepared in the repos (other tasks, referenced by name)

| Piece | Where | What it gives us |
| --- | --- | --- |
| `GET /api/health` | both apps | 200 when the app can reach its database, 503 when not. What every monitor points at. |
| Sentry | both apps | Code errors reported. Inert unless `SENTRY_DSN` is set. |
| `output: "standalone"` + `Dockerfile` | both apps | A small container image that GitHub Actions can build. |
| `.github/workflows/db-backup.yml` | KaguOs repo | Nightly encrypted `supabase db dump` uploaded to Cloudflare R2. |

---

## 0. Decisions and costs

### 0.1 The server

- [ ] **IONOS VPS "M+", 4 GB RAM, German datacenter.** Check the current price on the IONOS site before ordering (do not trust any number written here).
  - Why Germany: our users are mostly in Turkey; today everything runs in Tokyo (`hnd1` for Vercel, `ap-northeast-1` for Supabase). Germany is roughly 4 to 5 times closer.
- [ ] Ubuntu 24.04 LTS image.

### 0.2 Why 4 GB is the floor

Rough memory at rest:

| Piece | Approx. RAM |
| --- | --- |
| Coolify (its own containers, proxy, database) | 0.6 GB |
| Ubuntu + Docker | 0.3 GB |
| Supabase stack for KaguOs (slimmed) | 0.8 GB |
| Supabase stack for the website (slimmed) | 0.8 GB |
| Two Next.js containers | 0.4 GB |
| **Total** | **about 3 to 3.7 GB** |

- With 2 GB, Linux's out-of-memory killer would keep killing Postgres. Never go below 4 GB.
- 4 GB only works if (a) images are built on GitHub Actions, never on the server (a Next.js build alone can use 1.5 to 2 GB), and (b) we add 4 GB of swap (step 2.9).
- **Upgrade when:** RAM stays above about 85% for days, swap use keeps growing, or the OOM killer shows up in `dmesg`. First move is to resize the VPS, not to tune things.
- If money is the problem, the way down is to drop Coolify and run plain Docker Compose. It is not a smaller server.

### 0.3 Free tools we use

| Tool | For | Notes |
| --- | --- | --- |
| UptimeRobot or Better Stack | Is the site up? | Free tier, phone alerts. |
| Sentry (free plan) | Code errors | Needs `SENTRY_DSN`. |
| Cloudflare R2 | Backup storage | Free allowance; needs an account. |
| healthchecks.io | "Backup did NOT run" alarm | Free tier. |
| GitHub Container Registry (GHCR) | Docker images | Free for our usage; check current limits. |
| Resend | Auth + app email | Already used by KaguOs. |
| Let's Encrypt (via Coolify) | HTTPS | Free, automatic. |

### 0.4 Decisions to confirm before moving day

- [ ] DNS stays in Vercel for now (simplest, nothing to migrate). Moving to Cloudflare DNS is optional and later.
- [ ] Two Supabase stacks (one per app), not one shared. Why: isolation; a bad migration on the website cannot touch the internal OS.
- [ ] Server timezone is **UTC**. Why: Vercel cron runs in UTC, and logs from GitHub and Supabase are UTC. One timezone everywhere means fewer "off by 3 hours" confusions.
- [ ] Public hostnames (suggested; each needs a DNS A record to the VPS IP):
  - `coolify.kagusoftware.com` (Coolify dashboard)
  - `os.kagusoftware.com` (KaguOs)
  - `sb-os.kagusoftware.com` (KaguOs Supabase API, via Kong)
  - `kagusoftware.com` and `www.kagusoftware.com` (website, later)
  - `sb-web.kagusoftware.com` (website Supabase API)
  - `os-new.kagusoftware.com` (temporary, for testing before the real cutover)

---

## 1. Before moving day (free, nothing moves)

### 1.1 Monitors on the current URLs

- [ ] Create a free UptimeRobot (or Better Stack) account. Manual step for Parsa.
- [ ] Add HTTP monitors: `https://kagu-os.vercel.app/api/health`, `https://kagusoftware.com/api/health`, and the hosted Supabase API URL (a `GET` to `https://<ref>.supabase.co/auth/v1/health` with the anon key header; check current docs for which path answers without auth).
- [ ] Turn on phone push or email alerts.
- Why: we learn what "normal" looks like, and the same monitors keep working after the move (we only change the URL).

### 1.2 Sentry

- [ ] Create a free Sentry account and two projects (KaguOs, website). Manual step for Parsa.
- [ ] Set `SENTRY_DSN` and `NEXT_PUBLIC_SENTRY_DSN` in Vercel for each project. Leave `SENTRY_AUTH_TOKEN` / `SENTRY_ORG` / `SENTRY_PROJECT` for later (they are for source map upload; see each `.env.example`).
- Why: without a DSN Sentry does nothing; with it we see crashes before users tell us.

### 1.3 Backups green

- [ ] Create a Cloudflare R2 bucket and an API token limited to that bucket. Manual step for Parsa.
- [ ] Add the GitHub secrets that `.github/workflows/db-backup.yml` lists in its header comment (names live in that file).
- [ ] Run the workflow once by hand (GitHub, Actions tab, "Run workflow").
- [ ] Confirm: run is green, a file appears in R2.
- [ ] **Practice restore** (see `scripts/restore-check.md` if present): restore the dump into a throw-away local database and count rows.
- Why: today the free tier has no backups. A backup you have never restored is only a hope. This is also the dress rehearsal for the real data move.

### 1.4 `os.kagusoftware.com` on the current Vercel project

- [ ] Vercel dashboard, KaguOs project, Settings, Domains, add `os.kagusoftware.com`. Follow what Vercel shows (record values: check current docs).
- [ ] Confirm `https://os.kagusoftware.com/api/health` returns 200.
- Why: the mobile app will point at this name for good. The name never changes when the server behind it does.

### 1.5 Mobile app URL

- [ ] In `mobile/eas.json` change `EXPO_PUBLIC_WEB_URL` in all three profiles (currently `https://kagu-os.vercel.app`) to `https://os.kagusoftware.com`. The default in `mobile/app.config.ts` (the `WEB_URL` line) should change to match. Comments in that file say to change both together.
- [ ] Check `public/.well-known/apple-app-site-association` and `assetlinks.json`: universal links are derived from the host (`applinks:${WEB_HOST}`), so the new host must serve them.
- [ ] Rebuild with EAS and test on a phone (TestFlight) before the app goes public.
- Why: if the app is built with `.vercel.app`, every user would need an app update on moving day.

### 1.6 Lower DNS TTL (one day before)

- [ ] Vercel dashboard, Domains, kagusoftware.com, DNS records. Set TTL to the lowest allowed (60 seconds if possible) on `os` (and later `@`, `www`).
- Why: TTL is how long the internet caches the answer. Low TTL means the switch, and a rollback, take minutes instead of hours. Do it a day early so the old long TTL has expired.

### 1.7 Freeze window

- [ ] Choose a quiet window (for example a Friday evening Turkey time, not a month-end finance day; the finance cron runs 13:30 UTC on weekdays).
- [ ] Tell the team: "No data entry between X and Y." Why: anything written to the old database after we dump it is not in the new one.
- [ ] Merge nothing to `main` during the window.

### 1.8 Other prep

- [ ] Password manager entry created for: server root password (temporary), sudo user, Coolify admin, both Supabase stacks' secrets, R2 keys, `CRON_SECRET`.
- [ ] Note which Supabase dashboard auth settings are customized on both hosted projects (email templates, password rules, signups on/off, redirect URLs, providers). **These live in the dashboard, not in the database dump**, and must be copied by hand in step 4.6.

---

## 2. Server bootstrap

### 2.1 Order the server

- [ ] IONOS: order the VPS (Ubuntu 24.04, Germany). Note the IPv4 address. Manual step for Parsa.

### 2.2 SSH key from Windows

- **What:** create a key pair. **Why:** a key is far stronger than a password and lets us switch passwords off.

```bash
# [local] Git Bash
ssh-keygen -t ed25519 -C "parsa-kagu" -f ~/.ssh/kagu_ed25519
# set a passphrase when asked
```

- [ ] Add an alias so we type `ssh kagu`. File `~/.ssh/config`:

```
Host kagu
  HostName <VPS_IP>
  User parsa
  IdentityFile ~/.ssh/kagu_ed25519
  IdentitiesOnly yes
```

- [ ] Never share the file without `.pub`. Only `kagu_ed25519.pub` goes to the server.

### 2.3 First login and a non-root sudo user

```bash
# [local] first login as root with the password IONOS gave us
ssh root@<VPS_IP>
```

```bash
# [server] as root
apt update && apt full-upgrade -y
adduser parsa                      # pick a strong password; needed for sudo
usermod -aG sudo parsa
install -d -m 700 -o parsa -g parsa /home/parsa/.ssh
# paste the contents of kagu_ed25519.pub into this file:
nano /home/parsa/.ssh/authorized_keys
chown parsa:parsa /home/parsa/.ssh/authorized_keys
chmod 600 /home/parsa/.ssh/authorized_keys
```

- **Why:** day-to-day work as root means one typo can destroy everything.
- [ ] Open a **second** terminal and prove `ssh kagu` works and `sudo -v` works **before** locking anything down.

### 2.4 Disable password login and root SSH

Ubuntu 24.04 reads `/etc/ssh/sshd_config.d/*.conf` in alphabetical order and **the first value for a setting wins**. Providers often ship a file such as `50-cloud-init.conf` containing `PasswordAuthentication yes`. If our file sorts after it, ours is silently ignored. So we name ours `00-hardening.conf` so it is read first.

```bash
# [server]
sudo tee /etc/ssh/sshd_config.d/00-hardening.conf >/dev/null <<'EOF'
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
PubkeyAuthentication yes
EOF
sudo sshd -t                                  # syntax check; prints nothing if OK
sudo sshd -T | grep -Ei 'permitrootlogin|passwordauthentication|kbdinteractive'
# must show: permitrootlogin no / passwordauthentication no / kbdinteractiveauthentication no
sudo systemctl reload ssh                     # on Ubuntu the unit is "ssh"
```

- [ ] Keep the existing session open. From a new terminal: `ssh kagu` works; `ssh root@<VPS_IP>` is refused; `ssh -o PubkeyAuthentication=no parsa@<VPS_IP>` is refused.
- Why `sshd -T`: it prints the value sshd actually uses after merging all files, which is the only proof the lockdown worked.

### 2.5 Firewall: ufw

```bash
# [server]
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow 22/tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw allow 8000/tcp     # TEMPORARY: Coolify first-run dashboard. Removed in step 3.4.
sudo ufw enable
sudo ufw status verbose
```

- **Why:** only the doors we meant to open stay open.
- **Docker gotcha:** Docker writes its own firewall rules and ports a container publishes can bypass ufw. So ufw alone is not proof. After everything is deployed, check from outside (step 3.5) and look at `sudo ss -tlnp` on the server. Postgres (5432/6543) must never be reachable from the internet.

### 2.6 IONOS provider firewall

- [ ] IONOS Cloud Panel, find the firewall policy for the VPS (label and location: check current docs). Allow inbound TCP 22, 80, 443 (and 8000 temporarily). Attach it to the server.
- Why: a second wall in front of the server, and unlike ufw, Docker cannot bypass it. Optionally restrict 22 to our own IP if it is stable; otherwise leave open and rely on key-only login plus fail2ban.

### 2.7 Automatic security updates

```bash
# [server]
sudo apt install -y unattended-upgrades
sudo dpkg-reconfigure -plow unattended-upgrades    # choose Yes
systemctl status unattended-upgrades --no-pager
```

- **Why:** security patches without us remembering. Automatic reboot is off by default; we reboot ourselves in a quiet moment when `/var/run/reboot-required` exists.

### 2.8 fail2ban

```bash
# [server]
sudo apt install -y fail2ban
sudo tee /etc/fail2ban/jail.d/sshd.local >/dev/null <<'EOF'
[sshd]
enabled = true
backend = systemd
maxretry = 5
bantime = 1h
EOF
sudo systemctl enable --now fail2ban
sudo fail2ban-client status sshd
```

- **Why:** bots hammer port 22 within minutes of a server going online; this bans them after repeated failures.

### 2.9 Swap (4 GB) and swappiness

```bash
# [server]
sudo fallocate -l 4G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
echo 'vm.swappiness=10' | sudo tee /etc/sysctl.d/99-swap.conf
sudo sysctl --system
free -h          # Swap line should show 4.0Gi
```

- **Why:** swap is the cushion that keeps Postgres alive during a memory spike. Swappiness 10 tells Linux to use it only when needed.

### 2.10 Timezone and clock

```bash
# [server]
sudo timedatectl set-timezone UTC
timedatectl     # check "System clock synchronized: yes"
```

- **Why:** see 0.4. Matches Vercel cron timing.

### 2.11 Bootstrap done checklist

- [ ] `ssh kagu` works, root login refused, password login refused
- [ ] `ufw status` correct, IONOS firewall attached
- [ ] unattended-upgrades active, fail2ban running
- [ ] `free -h` shows swap, timezone UTC
- [ ] Reboot once (`sudo reboot`) and confirm everything came back.

---

## 3. Coolify install and lockdown

Coolify is the web dashboard that runs Docker apps, HTTPS certificates and scheduled tasks for us.

### 3.1 Install

```bash
# [server] check current docs (coolify.io/docs) for the exact one-liner; at the time of writing:
curl -fsSL https://cdn.coollabs.io/coolify/install.sh | sudo bash
```

- It installs Docker if missing and starts Coolify on port 8000. Needs root, hence `sudo`.
- **Why the official script:** it sets up Coolify's own proxy, database and update mechanism correctly.

### 3.2 First-run admin

- [ ] Open `http://<VPS_IP>:8000` **immediately** and register the admin account. Whoever registers first owns the server. Use a strong password from the password manager; turn on 2FA if offered.
- [ ] Follow the onboarding to use "localhost" (this server) as the server to deploy to.

### 3.3 Dashboard domain with HTTPS

- [ ] DNS (Vercel): A record `coolify` to `<VPS_IP>`.
- [ ] Coolify, Settings, set the instance domain to `https://coolify.kagusoftware.com` and save (label: check current docs).
- [ ] Wait for the certificate; open `https://coolify.kagusoftware.com`.
- Why: Without HTTPS the admin password travels in clear text.

### 3.4 Close port 8000

```bash
# [server]
sudo ufw delete allow 8000/tcp
sudo ufw status
```

- [ ] Remove 8000 from the IONOS firewall policy too.
- [ ] Verify from the Windows machine: `curl -m 5 http://<VPS_IP>:8000` must time out or refuse.

### 3.5 Check what is exposed

```bash
# [local] from outside
nmap -Pn -p 22,80,443,3000,5432,6543,8000 <VPS_IP>     # only 22, 80, 443 open
# [server]
sudo ss -tlnp
```

### 3.6 Notifications (do now, not later)

- [ ] Coolify, Notifications: add an email and/or Telegram destination; enable deployment failures, scheduled-task failures, and server disk/RAM alerts (names and thresholds: check current docs). Send a test.

---

## 4. Self-hosted Supabase (one per app, slimmed)

Both apps use Auth, Storage, Realtime, Row-Level Security and `pg_cron`, not only the database. So we run the Supabase stack, not plain Postgres. Without it we would have to rewrite login, uploads and live chat.

### 4.1 Create it

- [ ] Coolify, Project "KaguOs", Environment production, New Resource, Service, search "Supabase" (the template; check current docs for its name).
- [ ] Repeat later for the website in its own Project (see section 10).
- [ ] Name the services clearly: `kaguos-supabase`, `website-supabase`.

### 4.2 Which services stay, which can go

| Service | Keep? | Why |
| --- | --- | --- |
| `db` (Postgres) | **Must stay** | The data. |
| `auth` (GoTrue) | **Must stay** | Login, magic links, password reset. |
| `rest` (PostgREST) | **Must stay** | The apps' data queries. |
| `realtime` | **Must stay** | Live chat, typing, live tables. |
| `storage` | **Must stay** | Uploads (contracts, chat images, ...). |
| `kong` (API gateway) | **Must stay** | Single public entry for all of the above. |
| `meta` (postgres-meta) | **Must stay** | Studio and tooling use it; small. |
| `studio` | Optional | Dashboard UI; handy for learning, uses RAM. Keep it, but only reachable behind a login or on demand. Stop it if RAM is tight. |
| `analytics` (Logflare) | **Can disable** | Heavy; only powers log views. |
| `vector` | **Can disable** | Log shipper for analytics. Goes with analytics. |
| `imgproxy` | **Can disable** if we do not use image transformations | Check that the apps never call `/render/image/`. Search both repos for `transform:` in storage calls before disabling. |
| `functions` (edge functions) | **Can disable** if we have none | Check: no `supabase/functions` folder used by either app. |
| `supavisor` (pooler) | Optional | The apps use few connections; disable if the template allows (and the apps connect via `rest`, not directly). |

- Disabling analytics/vector in the template usually needs dependent settings (for example `db` and `kong` referencing logflare); **check current docs or the template's compose file** and test that the stack still boots. Do this on the rehearsal run, not on moving day.

### 4.3 New secrets

The self-hosted stack has its own JWT secret and keys. Do **not** reuse values from the hosted project.

- [ ] Generate `POSTGRES_PASSWORD`, `JWT_SECRET` (at least 32 random characters), `DASHBOARD_PASSWORD` etc. with the password manager or `openssl rand -base64 32`. The template may auto-generate some of them; use what it provides.
- [ ] Generate `ANON_KEY` and `SERVICE_ROLE_KEY`: they are JWTs signed with the new `JWT_SECRET`. Supabase's self-hosting docs have a generator; check current docs (the "generate API keys" step). Anything signing locally keeps the secret off third-party websites.
- [ ] Store all of it in the password manager. Never paste into chat or commit.
- Note: KaguOs reads `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and the website reads `NEXT_PUBLIC_SUPABASE_ANON_KEY`. On self-hosted, both get the `ANON_KEY` JWT (check current docs in case newer self-hosted versions support publishable/secret keys).

### 4.4 Public URL

- [ ] DNS: A record `sb-os` to `<VPS_IP>`.
- [ ] In Coolify, give the `kong` service the domain `https://sb-os.kagusoftware.com`.
- [ ] Set `SUPABASE_PUBLIC_URL` and `API_EXTERNAL_URL` to that address (variable names: check the template).
- Why: the browser talks to Supabase directly (login, realtime, uploads), so it needs a real HTTPS address. Realtime uses WebSockets; the proxy must allow them (Coolify's does by default; confirm in the smoke test).

### 4.5 Auth URLs

- [ ] `SITE_URL` = `https://os.kagusoftware.com`.
- [ ] `ADDITIONAL_REDIRECT_URLS` = every address that can receive an auth redirect: `https://os.kagusoftware.com/**`, `https://os-new.kagusoftware.com/**` (testing), the mobile app scheme `kaguos://**`, and local dev if needed. Copy the exact list from the hosted project (Dashboard, Authentication, URL Configuration).
- Why: if a redirect URL is missing, login links and password resets fail with a confusing error.

### 4.6 Email for Auth (Resend SMTP)

The hosted project used a built-in mailer. Self-hosted has none, so without SMTP no auth email (invite, reset, confirm) is ever sent.

- [ ] Set on the auth service (variable names as in the template; typical ones are `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_ADMIN_EMAIL`, `SMTP_SENDER_NAME`):
  - host `smtp.resend.com`
  - port `465` (or per Resend docs: check current docs)
  - user `resend`
  - pass = a Resend API key with "Sending access"
  - sender = an address on the **verified** `kagusoftware.com` domain (the same one `EMAIL_FROM` uses).
- [ ] Copy the customized auth **email templates** from the hosted dashboard by hand (they are not in the dump). On self-hosted they are set via environment variables or mounted template files (check current docs).
- [ ] Copy other hosted Auth settings noted in 1.8 (signups on/off, password rules, confirm email, providers).

### 4.7 `pg_cron`

- [ ] Confirm the extension is available and loaded in the self-hosted `db`:

```sql
select * from pg_available_extensions where name = 'pg_cron';
show shared_preload_libraries;       -- must include pg_cron
```

- KaguOs migration `0024_debug_task_autoarchive.sql` runs `create extension if not exists pg_cron with schema extensions;` then schedules job `archive-stale-done-debug-tasks` at `0 3 * * *`. The Supabase Postgres image ships `pg_cron`; whether it is preloaded by default in the template: check current docs.
- Why: a missing `pg_cron` makes that migration (and the data restore that includes the `cron` schema) fail halfway.

### 4.8 Start and check

- [ ] Deploy. Wait until all services are healthy in Coolify.
- [ ] `curl -s https://sb-os.kagusoftware.com/auth/v1/health -H "apikey: <ANON_KEY>"` returns JSON (path: check current docs).
- [ ] `curl -s https://sb-os.kagusoftware.com/rest/v1/ -H "apikey: <ANON_KEY>"` returns a response (an empty schema before restore is fine).
- [ ] `free -h` on the server: note the RAM with the stack idle. This number decides whether 4 GB is enough.

---

## 5. Data migration (per project)

Do this as a **rehearsal first** into the real new stack, throw it away, then do it again inside the freeze window. Same commands both times. KaguOs first; the website later (section 10).

### 5.0 Preconditions

- [ ] Freeze window active (step 1.7); no one is writing data.
- [ ] A fresh backup from the hosted project exists (`db-backup.yml` run, or the dumps below).
- [ ] Work on the VPS (fast network, Docker present), in a private directory:

```bash
# [server]
mkdir -p ~/migration && chmod 700 ~/migration && cd ~/migration
# Supabase CLI: install per current docs (npm package or the release binary).
```

- Connection string for the hosted DB: Dashboard, Connect. The direct connection (`db.<ref>.supabase.co`) is IPv6-only on the free tier; a VPS without IPv6 must use the **session pooler** string. Check current docs for which to use. Keep the string in an environment variable and out of shell history:

```bash
# [server]
read -rs HOSTED_DB_URL     # paste, press Enter (nothing is echoed)
export HOSTED_DB_URL
read -rs NEW_DB_URL        # postgresql://postgres:<POSTGRES_PASSWORD>@<host>:5432/postgres
export NEW_DB_URL
```

- Note: the new stack's Postgres is not published to the internet. Reach it from the server itself (for example with `docker exec -i <db-container> psql ...`, or temporarily via the Coolify-provided local port). Never open 5432 publicly. Exact container name: `docker ps | grep supabase-db`.

### 5.1 Dump from hosted

> Use `scripts/backup-dump.sh` and `scripts/backup-restore.sh` instead of typing the commands in 5.1 and
> 5.2: they cover what the plain dump misses, and are tested on every push. See [ci-cd.md](ci-cd.md#backups).

```bash
# [server] three files, as in Supabase's own migration guide (check current docs for flag changes)
supabase db dump --db-url "$HOSTED_DB_URL" -f roles.sql --role-only
supabase db dump --db-url "$HOSTED_DB_URL" -f schema.sql
supabase db dump --db-url "$HOSTED_DB_URL" -f data.sql --use-copy --data-only
ls -lh *.sql
```

- **Why three files:** roles first (database users the schema refers to), then structure, then rows, so each step can find what it needs.
- `supabase db dump` needs Docker on the machine running it (it runs `pg_dump` in a container). That is another reason to run it on the VPS.
- Whether `data.sql` includes `auth` and `storage` schema data: **check current docs**; we need `auth.users` and `auth.identities` to keep user accounts and password hashes.
- [ ] Encrypt and copy the three files off-server into the password-manager-class safe storage after the move; they contain password hashes. Delete the server copies when done (step 5.9).

### 5.2 Restore into the new stack

Order matters: roles, schema, data.

```bash
# [server] check current docs for any Supabase-recommended flags
psql "$NEW_DB_URL" -f roles.sql
psql "$NEW_DB_URL" --single-transaction -v ON_ERROR_STOP=1 -f schema.sql
psql "$NEW_DB_URL" -v ON_ERROR_STOP=1 \
  -c "SET session_replication_role = replica;" -f data.sql
```

- **Why `ON_ERROR_STOP`:** a half-restored database that looks fine is the worst outcome; stop at the first error.
- **Why `session_replication_role = replica`:** switches off triggers during the load so rows are not changed by side effects. Use it in the same session as the load (if the client opens a new connection per command, put the `SET` at the top of a wrapper file and `\i data.sql`).
- Expect harmless "already exists" noise for objects the new stack created itself (`auth`, `storage`, `realtime` schemas). Read every error; do not ignore unknown ones. If a statement fails because an object already exists in a managed schema, remove that statement from the dump rather than forcing it. Record it in the Lessons log.
- The roles dump may contain Supabase's own roles; restoring over the new stack's roles can fail or overwrite passwords the stack needs. If unsure, skip `roles.sql` and recreate only custom roles by hand. Check current docs.

### 5.3 Row counts, table by table

On both sides run the same query. Exact counts (not estimates):

```sql
-- generate one count query per table in public, auth and storage
select format('select %L as tbl, count(*) from %I.%I;', schemaname||'.'||tablename, schemaname, tablename)
from pg_tables
where schemaname in ('public','auth','storage')
order by 1;
```

- [ ] Run the generated statements on hosted (`psql "$HOSTED_DB_URL"`) and on new, save both outputs (`> counts_hosted.txt`, `> counts_new.txt`) and `diff` them. **Zero differences** is the pass mark.
- [ ] Sanity: sums like `select sum(amount) from <a finance table>` match on both sides for 2 or 3 important tables.
- [ ] Sequences: compare `select last_value from <sequence>` for tables with serial ids; new inserts must not collide. (Dumps normally carry sequence positions; verify.)

### 5.4 Realtime publication membership

Live tables are the ones in the `supabase_realtime` publication (many migrations add tables to it, for example `messages`, `message_reads`, `debug_tasks`, `debug_focus`, `test_cases`; migration `0029_realtime_everywhere.sql` adds it broadly).

```sql
select schemaname, tablename from pg_publication_tables
where pubname = 'supabase_realtime' order by 1, 2;
```

- [ ] Run on both and `diff`. A table missing on the new side means chat or the board silently stops updating live.
- [ ] Fix a missing one with `alter publication supabase_realtime add table public.<table>;`
- [ ] Also check the `realtime` tenant is configured by the template (Realtime service healthy in Coolify).

### 5.5 `pg_cron` jobs

```sql
select jobid, jobname, schedule, command, active from cron.job order by jobid;
```

- [ ] Same list on both sides. KaguOs expects at least `archive-stale-done-debug-tasks` (`0 3 * * *`).
- [ ] If missing, re-run the `cron.schedule(...)` from migration `0024_debug_task_autoarchive.sql`. The jobs run in the database's timezone setting (UTC by default); confirm the schedule hours still mean what we want.
- [ ] After the first scheduled time passes, check `select * from cron.job_run_details order by start_time desc limit 5;`.

### 5.6 Storage files

The database dump moves the rows describing files (`storage.objects`), **not the files themselves**. Files are copied separately.

Buckets (confirmed from the SQL files):

| App | Bucket | Public? |
| --- | --- | --- |
| KaguOs | `contracts` | private |
| KaguOs | `learn` | private |
| KaguOs | `debug` | private |
| KaguOs | `chat-images` | private |
| KaguOs | `finance` | private |
| Website | `lead-screenshots` | **public** |
| Website | `learning-images` | **public** |

- [ ] Count objects per bucket on the hosted side first:

```sql
select bucket_id, count(*), pg_size_pretty(sum((metadata->>'size')::bigint))
from storage.objects group by 1 order by 1;
```

- [ ] Set up `rclone` with two S3 remotes (check current docs for each side's endpoint and key creation):
  - hosted: S3 endpoint `https://<ref>.supabase.co/storage/v1/s3`, region as shown in the project's Storage settings, with S3 access keys created in the hosted dashboard (Storage, S3 connection).
  - new: `https://sb-os.kagusoftware.com/storage/v1/s3` with the S3 credentials configured in the self-hosted storage service (check the template for the variable names).
  - `rclone config` creates them interactively; secrets stay in `~/.config/rclone/rclone.conf` (mode 600).
- [ ] Copy each bucket and then compare:

```bash
# [server]
for b in contracts learn debug chat-images finance; do
  rclone copy hosted:$b new:$b --progress --checksum
  rclone check hosted:$b new:$b --one-way
  echo "$b: $(rclone size hosted:$b --json) / $(rclone size new:$b --json)"
done
```

- [ ] **Open question to settle in the rehearsal:** if `storage.objects` rows were already restored from the dump, uploading through the S3 API may conflict or create duplicate metadata. Two clean options: (a) exclude `storage.objects` from the data restore and let the S3 copy create the rows; (b) restore the rows and copy the raw files into the storage backend. We decide in the rehearsal and write the answer here. If neither is clean, stop and ask.
- [ ] Bucket settings (public flag, file size limit, allowed MIME types) and storage policies: confirm they came across (`select id, public, file_size_limit, allowed_mime_types from storage.buckets;`).
- [ ] Spot check: open one private file via a signed URL in the app, and one public file by direct URL.
- [ ] Look for full hosted URLs saved in data (public image URLs especially):

```sql
-- run per table/column we suspect; find stored absolute URLs to the old project
select count(*) from public.<table> where <column> like '%supabase.co%';
```

  Rewrite any such rows to the new host in a transaction, with a backup in hand.

### 5.7 Users and logins

- **Every user will be logged out once.** The new stack has a new `JWT_SECRET`, so the old tokens in people's browsers and phones no longer validate. They sign in again.
- **Passwords survive.** `auth.users` carries the password hashes (bcrypt) and they move with the data. Verify with a real account (not a review account) in the smoke test.
- The App Store review account (`REVIEW_ACCOUNT_EMAILS`) moves with the data; test it too.
- Tell the team in the freeze announcement.

### 5.8 Final check on the new database

- [ ] `diff counts_hosted.txt counts_new.txt` empty
- [ ] realtime publication list equal
- [ ] `cron.job` equal
- [ ] bucket object counts and sizes equal
- [ ] RLS still on: `select relname, relrowsecurity from pg_class where relnamespace='public'::regnamespace and relkind='r' and not relrowsecurity;` returns no tables that should be protected.

### 5.9 Clean up

- [ ] Delete `roles.sql`, `schema.sql`, `data.sql` and `counts_*.txt` from the server (`shred -u`), once the encrypted copy is stored. They contain real user data.
- [ ] `unset HOSTED_DB_URL NEW_DB_URL`.

---

## 6. Deploying the apps

### 6.1 GitHub Actions builds, Coolify pulls

The 4 GB server never builds. Flow: push to `main` then GitHub Actions builds the Docker image (using the `Dockerfile` in each repo) and pushes it to GHCR (`ghcr.io/<owner>/<repo>:<tag>`), then Coolify pulls and restarts.

- [ ] Add a workflow `.github/workflows/docker-publish.yml` in each repo (**not written yet; draft it as part of moving-day prep**). Login with the built-in `GITHUB_TOKEN`; `docker/build-push-action`; tags: `latest` and the commit SHA (check current docs for action versions).
- [ ] **Important:** in Next.js, variables beginning with `NEXT_PUBLIC_` are baked into the browser code **at build time**, not read at runtime. So `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (or `..._ANON_KEY` for the website), `NEXT_PUBLIC_SITE_URL` and `NEXT_PUBLIC_SENTRY_DSN` must be passed to the image build as build args (GitHub Actions variables or secrets). The `Dockerfile` in each repo shows which args it accepts. Changing them means rebuilding the image; editing them in Coolify later is not enough.
- [ ] Make the GHCR package private and give Coolify a token (a GitHub personal access token with `read:packages`) so it can pull. Coolify, Keys/Registries (label: check current docs). Do not put the token in any repo.
- [ ] In Coolify: New Resource, Docker Image, `ghcr.io/<owner>/<repo>` with tag `latest` (or a pinned SHA for safer rollbacks). Domain `https://os-new.kagusoftware.com` for testing; the exposed port is the one in the `Dockerfile` (check it, likely 3000).
- [ ] Set the health check in Coolify to path `/api/health`.

### 6.2 Environment variables: KaguOs

Set in Coolify (runtime) unless marked **build**.

| Variable | Value | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://sb-os.kagusoftware.com` | **build** (also fine at runtime) |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | new `ANON_KEY` | **build** |
| `SUPABASE_SERVICE_ROLE_KEY` | new `SERVICE_ROLE_KEY` | runtime, secret, server only |
| `NEXT_PUBLIC_SITE_URL` | `https://os.kagusoftware.com` | **build**; no trailing slash. Emailed links are built from it. Without it the app falls back to a Vercel variable that will not exist. |
| `RESEND_API_KEY` | existing Resend key | runtime |
| `EMAIL_FROM` | `KaguOs <hello@kagusoftware.com>` (as today) | runtime |
| `EMAIL_REPLY_TO` | as today, optional | runtime |
| `CRON_SECRET` | new long random string | runtime; also used by the scheduled task (6.4) |
| `REVIEW_ACCOUNT_EMAILS` | as today | runtime |
| `ASSISTANT_BRAIN_URL`, `ASSISTANT_BRAIN_KEY` | as today | runtime; the Mac "brain" must still be reachable from Germany |
| `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN` | from Sentry | `NEXT_PUBLIC_` one is **build** |
| `APP_VERSION` | the commit SHA | optional, see `.env.example` |

Not needed on the server: `SUPABASE_ACCESS_TOKEN` (only for scripts run on a developer machine), `VERCEL_TOKEN`.

### 6.3 Environment variables: website

| Variable | Value | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://sb-web.kagusoftware.com` | **build** |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | the website stack's `ANON_KEY` | **build** |
| `SUPABASE_SERVICE_ROLE_KEY` | the website stack's `SERVICE_ROLE_KEY` | runtime, secret |
| `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN` | from Sentry | one is **build** |
| `APP_VERSION` | commit SHA | optional |

(Re-read `Kagu-website/.env.example` on the day; it is the source of truth for the list.)

### 6.4 The finance cron

Today `vercel.json` has `{ "path": "/api/cron/finance", "schedule": "30 13 * * 1-5" }`: 13:30 **UTC**, Monday to Friday. Vercel adds the `Authorization: Bearer $CRON_SECRET` header for us. Off Vercel, we must send it ourselves. The route returns 401 unless the header matches `CRON_SECRET`.

- [ ] Coolify, the KaguOs application, Scheduled Tasks, add:
  - name: `finance-cron`
  - frequency: `30 13 * * 1-5`
  - command (runs **inside** the app container, so the container must contain `curl`; if the slim image lacks it, use a `node -e` one-liner or add curl to the `Dockerfile`; check the image):

```sh
curl -fsS -m 60 -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/finance
```

  - Confirm the port in the `Dockerfile` and that the container sees `CRON_SECRET` (runtime env).
- [ ] Timezone: Coolify runs tasks in the server's timezone setting (check current docs). With the server in UTC, `30 13 * * 1-5` matches today's behavior.
- [ ] Test by hand: use the task's "Execute now" button (label: check current docs) and read its execution log. A `401` means the secret is wrong; a `200` means the route ran.
- [ ] Do not forget to keep the Vercel cron running until cutover, then **disable it** (remove the cron or the project) after, or two things will run the same job.

### 6.5 Remove Vercel-only bits (after we leave, not before)

- `@vercel/speed-insights` (KaguOs) and `@vercel/analytics` (website) do nothing off Vercel. Remove them in a normal clean-up commit once the move is stable. Not part of moving day.

---

## 7. Cutover

Do the website later; this section is written for KaguOs.

### 7.1 Test on the temporary name first

- [ ] DNS: A record `os-new` to `<VPS_IP>`.
- [ ] Open `https://os-new.kagusoftware.com`, padlock OK.
- Why: we find problems while the real name still points at the working Vercel site.

### 7.2 Smoke tests (all on `os-new` before switching, again on `os` after)

- [ ] `curl -i https://os-new.kagusoftware.com/api/health` returns 200.
- [ ] **Login** with a real account (existing password works). Wrong password is refused.
- [ ] **Upload an image** in chat or a debug task; it appears; reload and it still loads (signed URL works).
- [ ] **Realtime:** open two browsers as two users; send a chat message and see it appear live; typing indicator shows; a board change shows live. Reload mid-way to confirm the WebSocket reconnects.
- [ ] **Email link:** trigger a password reset or invite; the email arrives from the Resend sender; the link goes to the right host (`os.kagusoftware.com`) and works.
- [ ] **Cron:** run the Coolify scheduled task manually; log shows 200; the finance data changed as expected.
- [ ] **Mobile app** (built in 1.5): opens, logs in, push and file upload work, universal link opens the app.
- [ ] No red errors in the browser console; Sentry shows no new error from the new environment.

### 7.3 The switch (in the freeze window)

- [ ] Re-do the data sync of section 5 now if this is the real run (fresh dump from hosted, restore, verify). The final state must be fresh data; a rehearsal copy is stale.
- [ ] Coolify: change the app's domain from `os-new...` to `https://os.kagusoftware.com`, and confirm `NEXT_PUBLIC_SITE_URL` already says `https://os.kagusoftware.com` (the build-time variable; if the image was built with the temp name, rebuild).
- [ ] Add `os.kagusoftware.com` to Supabase's `ADDITIONAL_REDIRECT_URLS` if it is not there yet (4.5).
- [ ] Vercel DNS: replace the `os` record with **A `os` to `<VPS_IP>`**. Note the old record's exact type and value before deleting it; the rollback needs it.
- [ ] `dig +short os.kagusoftware.com` shows the VPS IP; `curl -I https://os.kagusoftware.com/api/health`.
- [ ] Wait for the HTTPS certificate if it was not issued yet (Let's Encrypt needs the name to point at the server and port 80 open).
- [ ] Repeat the smoke tests of 7.2 on `os`.
- [ ] **MCP finance connector:** claude.ai, Settings, Connectors: update the custom connector URL to `https://os.kagusoftware.com/api/mcp` (the route is `src/app/api/mcp`). Reconnect and run a simple finance question.
- [ ] **Worker for the website (stays on a Mac):** only after the website moves (section 10): in the worker's `.env` set `SUPABASE_URL` to `https://sb-web.kagusoftware.com` and `SUPABASE_SERVICE_ROLE_KEY` to the new service key; restart; run a job with `RUN_ONCE=1`.
- [ ] Switch the monitors (9.1) to the new URLs.
- [ ] Announce: "Done, please log in again."

### 7.4 After the switch

- [ ] Leave Vercel and hosted Supabase **untouched and running** (rollback target). Remove only the `crons` entry or disable the Vercel cron to avoid double runs.
- [ ] Hosted free-tier projects can pause when idle (check current docs for the rule). Keep it alive and recoverable until the observation period is over, or remember to restore it from the pause if we need to roll back.
- [ ] Switch the backups to the new server (9.4).
- [ ] Raise the DNS TTL back to normal after one stable week.

---

## 8. Rollback plan

Goal: back on Vercel + hosted Supabase within minutes. It works because we never touch the old stack during the move.

### 8.1 When to roll back

- Login or data is broken for users and not fixable within about 30 minutes.
- Data looks wrong or missing after the restore.
- The server is unstable (OOM, disk, network).

### 8.2 Steps

- [ ] **Stop writes to the new side:** put the app on the new server in maintenance (stop the container in Coolify). Why: from this moment new data lands nowhere.
- [ ] **DNS back:** Vercel DNS: delete the `A os` record and recreate the original record exactly as noted in 7.3 (Vercel's value for a custom domain: check current docs). Low TTL means this takes effect in minutes.
- [ ] Check `dig +short os.kagusoftware.com`, then `curl -I https://os.kagusoftware.com/api/health` on Vercel.
- [ ] Vercel still has its original env vars pointing at the **hosted** Supabase, so nothing else changes. Confirm login works.
- [ ] Re-enable the Vercel cron.
- [ ] MCP connector URL back; mobile app keeps working because the hostname is the same.
- [ ] Everyone is logged out again (hosted JWT secret differs from the new one). Tell the team.
- [ ] Post in the channel: rollback done, time of the last good write.

### 8.3 Data written in between

Rows created on the new server between cutover and rollback exist only there.

- [ ] If the window is short (a few minutes) and no one used the app: nothing to do.
- [ ] Otherwise dump only those rows from the new DB (for example by `created_at > '<cutover time>'` per table with `psql -c "\copy (select ...) to ..."`) and insert them into the hosted DB by hand, table by table, mind foreign keys and uploaded files (copy new objects back with `rclone`). This is manual and error-prone: that is why the freeze window and a quick decision matter.
- [ ] If unsure, ask the team to re-enter a handful of records rather than risking the hosted data.
- [ ] Keep the new server and its data intact (do not delete it) until we understand what failed. Record it in the Lessons log (section 11).

### 8.4 Rollback drill

- [ ] During the rehearsal, practice 8.2 on `os-new` or with a copy domain so we know how long it really takes.

---

## 9. Whistleblowers after the move

Silence is not good news. We want a message when something is wrong, before a user tells us.

### 9.1 Uptime monitors

- [ ] UptimeRobot or Better Stack: `https://os.kagusoftware.com/api/health` (every 1 to 5 minutes), `https://kagusoftware.com/api/health` (after the website moves), the self-hosted Supabase API (`https://sb-os.kagusoftware.com/auth/v1/health`, `https://sb-web.kagusoftware.com/auth/v1/health`; may need the anon key header, check current docs).
- [ ] Alerts to phone push and email.

### 9.2 Sentry

- [ ] Same DSNs as before. Alert rule: "new issue" and "issue spike" to email.

### 9.3 Coolify server notifications

- [ ] Already enabled in 3.6: disk, RAM/CPU thresholds, deploy and scheduled-task failures, to email and Telegram.

### 9.4 Backups on the new server, with a dead-man's switch

`db-backup.yml` on GitHub reaches databases over the internet; the new Postgres is deliberately **not** exposed. So the nightly job moves onto the server.

- [ ] Create a healthchecks.io check per app (schedule 1 day, grace 2 hours). Manual step for Parsa. The check gives a unique ping URL (treat it as a secret).
- [ ] Write a script on the VPS (to be written and tested during the rehearsal, **not written yet**) that: runs `pg_dump` inside the `supabase-db` container, encrypts it the same way `db-backup.yml` does (same key; see that file), uploads with `rclone` to the R2 bucket, and **only on success** calls `curl -fsS <ping URL>`.
- [ ] Run it with a Coolify scheduled task on the host or a root `cron`/systemd timer (check current docs for host-level tasks); nightly.
- [ ] Storage files: add a weekly `rclone sync` of the buckets to R2 as well. The dump holds only the database.
- [ ] Disable the old GitHub `db-backup.yml` schedule once the new one is green, otherwise it keeps backing up the (now stale) hosted database.
- [ ] **Restore test every quarter**: restore the latest R2 backup into a scratch database and run the row-count query from 5.3.
- Why a dead-man's switch: a failing backup job that sends nothing looks exactly like a healthy one. healthchecks.io alarms when the ping does **not** arrive.

### 9.5 What each alert means and first response

| Alert | What it means | First response |
| --- | --- | --- |
| Monitor: `/api/health` is down (503) | The app is up but cannot reach its database. | Check the Supabase stack in Coolify (is `db` healthy?). `docker ps`, `docker logs <db>`, `free -h`, `df -h`. |
| Monitor: `/api/health` times out or connection refused | App container or the proxy or the whole server is down. | Coolify dashboard reachable? If not, SSH in. `docker ps`, restart the app container; check IONOS panel for server status. |
| Monitor: Supabase API down | Kong, auth or the stack stopped. | Coolify, the Supabase service, look for the stopped container, read its logs; restart that one container, not everything. |
| Coolify: disk above threshold | Backups, Docker images or logs filling the disk. | `df -h`, `docker system df`; `docker image prune`; look for huge logs. Do not delete volumes. |
| Coolify: RAM above threshold | Memory pressure; swap in use. | `free -h`, `docker stats --no-stream`. If it persists for days: disable studio, then upgrade the VPS (0.2). |
| Coolify: scheduled task failed (finance cron) | Cron request failed (401, 5xx, container down). | Read the task's execution log; 401 means the secret; run it by hand. |
| Sentry: new issue or spike | A code error. | Open the issue; is it new after a deploy? Roll back the image tag in Coolify if it is severe. |
| healthchecks.io: backup missing | The backup did not run or failed. | Run it by hand now; read the log; fix before tomorrow. A day without a backup is a day of risk. |
| TLS certificate expiry warning | Let's Encrypt renewal failed. | Check DNS still points to the server and port 80 is open; look at the proxy logs in Coolify. |

---

## 10. Order of migration

1. **KaguOs first.** Internal, smaller blast radius, and the team can tell us what is wrong.
2. **Observe for one week.** Watch: RAM and swap, disk, alerts, backup pings, Sentry, realtime quality, cron runs, email delivery.
3. **Then the website**, with the same recipe (sections 4 to 8), differences:
   - Its own Supabase stack and hostname `sb-web.kagusoftware.com`.
   - Its SQL lives as loose files in `supabase/` (no `migrations/` folder). The dump is the source of truth; do not re-run the files.
   - Two **public** buckets (`lead-screenshots`, `learning-images`): public URLs must keep working. Check no content stores the old hosted URL (5.6).
   - Public traffic: cutover is `kagusoftware.com` and `www` in Vercel DNS: replace the A/CNAME records with A to `<VPS_IP>` (note the old values). **Do not touch MX/TXT/DKIM/SPF records**: they carry Resend and any other email for the domain.
   - The Mac worker needs the new `SUPABASE_URL` and service key (7.3).
   - Contact-form and lead flows must be tested end to end.
4. Re-check RAM with both stacks running. If swap is constantly in use, upgrade (0.2).

---

## 11. Lessons log

We expect to learn by breaking things. After **every** surprise, however small, add a row. The last column is the important one: it is how the runbook gets better.

| Date | What broke | Why | What we check from now on |
| --- | --- | --- | --- |
| _example_ 2026-01-01 | _Login worked on the test domain but failed after the switch._ | _`NEXT_PUBLIC_SITE_URL` was baked into the image at build time with the test hostname._ | _Rebuild the image after changing any `NEXT_PUBLIC_` variable; add to the cutover checklist._ |
|  |  |  |  |
|  |  |  |  |
|  |  |  |  |
