# Deploying ReLISA MRV to DigitalOcean

The system and its API run on one droplet at **https://relisamrv.geoenvis.org** (API under `/api/`), next to ReLISA Collect.
Code lives in a private GitHub repository; every push to `main` is checked, then deployed to the droplet automatically.

```
internet ──443──► Caddy (HTTPS) ──► frontend (nginx: React app) ──/api, /admin, /media──► backend (Django) ──► db (PostGIS)
```

Only ports 22, 80 and 443 are open. The database is never exposed.

---

## 1. Put the code on GitHub (once)

First put the automatic-deploy workflow where GitHub looks for it (it was saved under a plain name):

```powershell
cd E:\Relisa\mrvdec2026\relisa-mrv7\relisa-mrv\relisamrv_deploy
mkdir .github\workflows
move deploy\github-deploy.yml .github\workflows\deploy.yml
```

On GitHub, create a **private** repository, e.g. `geoenvis/relisa-mrv` (no README, no .gitignore). Then, in this folder:

```powershell
git init -b main
git add .
git status            # check: no .env, no node_modules, no media
git commit -m "ReLISA MRV: first deployable version"
git remote add origin https://github.com/<your-account>/relisa-mrv.git
git push -u origin main
```

The first workflow run will fail at the deploy step until step 5 is done; that is expected.

## 2. Create the droplet

DigitalOcean → your ReLISA project → **Create → Droplets**:

| Setting | Value |
|---|---|
| Region | Same as the ReLISA Collect droplet |
| Image | Ubuntu 24.04 LTS |
| Size | Basic, Regular, **2 vCPU / 4 GB** (about US$24/month). 2 GB works for a small team but builds are slow. |
| Authentication | SSH key (your own) |
| Hostname | `relisamrv` |
| Backups | Recommended (weekly, +20 %) |

Note the droplet's IPv4 address.

## 3. Point the address at the droplet

Wherever `geoenvis.org`'s DNS is managed (the same place as `relisacollect`), add:

| Type | Host | Value | TTL |
|---|---|---|---|
| A | `relisamrv` | droplet IPv4 | 3600 |

Check with `nslookup relisamrv.geoenvis.org` before step 4's last command, so Caddy can get the certificate.

## 4. Set up the droplet (once)

```bash
ssh root@<droplet-ip>
curl -fsSLO https://raw.githubusercontent.com/<your-account>/relisa-mrv/main/deploy/server-setup.sh   # private repo: copy the file over with scp instead
bash server-setup.sh
```

Give the droplet read access to the repository with a **deploy key**:

```bash
su - deploy
ssh-keygen -t ed25519 -C relisamrv-droplet -f ~/.ssh/id_ed25519 -N ""
cat ~/.ssh/id_ed25519.pub
```

GitHub → repository → **Settings → Deploy keys → Add deploy key**, paste it, read-only. Then:

```bash
git clone git@github.com:<your-account>/relisa-mrv.git /opt/relisamrv
cd /opt/relisamrv
cp env.production.example .env
nano .env        # fill every change-me (openssl rand -base64 48 for secrets); set ACME_EMAIL
docker compose up -d --build
docker compose logs -f backend     # wait for "Booting worker", then Ctrl+C
```

Open https://relisamrv.geoenvis.org. On the first start the demo data is loaded (`SEED_DEMO=1`); then set `SEED_DEMO=0` in `.env`.

**Before sharing the link**, change every demo password:

```bash
docker compose exec backend python manage.py changepassword admin
# and analyst, enum1, lab, viewer — or deactivate them in /admin/
```

## 5. Turn on automatic deployment

Make a key that GitHub Actions uses to log in as `deploy` (on your PC or the droplet):

```bash
ssh-keygen -t ed25519 -C github-actions -f gha_key -N ""
```

- Add `gha_key.pub` to `/home/deploy/.ssh/authorized_keys` on the droplet.
- GitHub → repository → **Settings → Secrets and variables → Actions → New repository secret**:
  - `DROPLET_HOST` = droplet IPv4
  - `DROPLET_USER` = `deploy`
  - `DROPLET_SSH_KEY` = contents of `gha_key` (the private one)
- Delete `gha_key` from your PC afterwards.

From now on: change code locally → `git commit` → `git push` → GitHub checks the frontend build, then the droplet pulls and rebuilds (about 3–6 minutes). Progress is in the repository's **Actions** tab.

## 6. Day-to-day

| Task | Command (in `/opt/relisamrv` as `deploy`) |
|---|---|
| Status | `docker compose ps` |
| Logs | `docker compose logs -f backend` |
| Django command | `docker compose exec backend python manage.py <command>` |
| Pull field-app surveys | `docker compose exec backend python manage.py pull_collect` |
| Restart | `docker compose restart backend` |
| Nightly backup | `chmod +x deploy/backup.sh` and `crontab -e` → `30 2 * * * /opt/relisamrv/deploy/backup.sh` |
| Restore DB | `docker compose exec -T db pg_restore -U relisamrv -d relisamrv --clean < backups/db_YYYY-MM-DD.dump` |

GPS and the camera in Field collection work on this address because it is HTTPS.

## What differs from the development folders

This folder is a copy of `relisamrv_backend` and `relisamrv_frontend`; the originals were not changed. In the copy:

- `backend/relisamrv_backend/settings.py`: the Windows GDAL/GEOS paths apply only on Windows; the database password has no default (it must come from `.env`); an old commented-out secret key was removed; HTTPS proxy settings were added, and the server refuses to start with `DJANGO_DEBUG=0` and the development secret key.
- `backend/Dockerfile`: starts `relisamrv_backend.wsgi` (was `config.wsgi`).
- `frontend/nginx.conf`: passes HTTPS through to Django and caches built files.
- New: `docker-compose.yml`, `deploy/Caddyfile`, `deploy/server-setup.sh`, `deploy/backup.sh`, `env.production.example` (copied to `.env` on the droplet), `.gitignore`, and `deploy/github-deploy.yml` (moved to `.github/workflows/deploy.yml` in step 1).
