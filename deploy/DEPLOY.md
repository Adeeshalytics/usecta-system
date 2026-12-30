# Deploying USECTA Procurement System

Everything (frontend, backend, database, HTTPS) runs on **one Oracle Cloud VM** with
Docker Compose, at **https://portal.usecta.com**:

| URL | What |
|---|---|
| `https://portal.usecta.com` | USECTA staff app (sign in) |
| `https://portal.usecta.com/supplier` | Supplier portal (link to send suppliers) |
| `https://portal.usecta.com/buyer` | Buyer portal (link to send buyers / clients) |

Caddy terminates HTTPS (free Let's Encrypt certificate, renewed automatically) and routes
`/api/*` to the backend and everything else to the frontend. PostgreSQL is not reachable
from the internet.

---

## 1. Create the server (Oracle Cloud console, India South – Hyderabad)

> **Free Trial:** when the trial ends, anything that is *not* Always Free is deleted. Use
> only the settings below (they are Always Free eligible) and keep total boot volumes
> ≤ 200 GB. After the trial, consider upgrading the account to **Pay As You Go**: it
> still costs nothing within the Always Free limits, and it stops Oracle from reclaiming
> "idle" Always Free instances.

1. **Compute → Instances → Create instance**
   - Name: `usecta`
   - Image: **Canonical Ubuntu 24.04** (the *aarch64* build is picked automatically for Ampere)
   - Shape: **Ampere → VM.Standard.A1.Flex**, **2 OCPU / 12 GB** (Always Free eligible)
   - Networking: create a new VCN with a **public subnet**, *Assign a public IPv4 address*
   - SSH keys: upload your public key (or let Oracle generate one and **download it**)
   - Boot volume: 100 GB
   - If you get *"Out of host capacity"*, retry later or try 1 OCPU / 6 GB.
2. **Keep the IP address fixed:** Networking → *IP management* → *Reserved public IPs* →
   reserve one and assign it to the instance's VNIC (so the IP survives stop/start).
3. **Open the web ports:** Networking → your VCN → *Security lists* → Default →
   *Add ingress rules*: source `0.0.0.0/0`, TCP, destination port **80**; same for **443**.
   (SSH port 22 is already open.)

## 2. Prepare the server

```bash
ssh ubuntu@<SERVER_IP>

# Oracle's Ubuntu image also blocks 80/443 in its own firewall:
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
sudo netfilter-persistent save

# Docker + Compose
sudo apt update && sudo apt install -y docker.io docker-compose-v2 git
sudo usermod -aG docker ubuntu && newgrp docker
```

Security updates install automatically on Ubuntu (`unattended-upgrades`).

## 3. Get the code and settings

```bash
sudo mkdir -p /opt/usecta && sudo chown ubuntu:ubuntu /opt/usecta
git clone https://github.com/Adeeshalytics/usecta-system.git /opt/usecta
cd /opt/usecta
cp deploy/.env.example .env && chmod 600 .env
nano .env          # fill in: POSTGRES_PASSWORD, SECRET_KEY, SEED_ADMIN_PASSWORD, RESEND_API_KEY
```

- The repository is private: `git clone` asks for your GitHub username and a
  **personal access token** (GitHub → Settings → Developer settings → Tokens, read-only
  access to this repo) instead of a password.
- Generate random values with `openssl rand -hex 32`.
- `.env` holds every secret; it is never committed.

## 4. Point the domain at the server (Vercel DNS)

Vercel → Domains → **usecta.com** → DNS records → **Add**:
`Type A`, `Name portal`, `Value <SERVER_IP>`, TTL 60.
Leave the Zoho MX and Resend records as they are.

Check it resolves before continuing: `nslookup portal.usecta.com` should return the IP.

## 5. Start

```bash
cd /opt/usecta
docker compose -f docker-compose.prod.yml up -d --build   # first build: ~5–10 min
docker compose -f docker-compose.prod.yml ps               # all services "Up"
curl https://portal.usecta.com/health                      # {"status":"ok"}
```

Caddy gets the HTTPS certificate on the first request (needs step 4 to be done).

## 6. Move the existing data from the laptop

On the **laptop** (dev stack running):

```bash
docker compose exec -T postgres pg_dump -U spmc -d spmc_tender -Fc > usecta.dump
scp usecta.dump ubuntu@<SERVER_IP>:/opt/usecta/
```

On the **server**:

```bash
cd /opt/usecta
P="docker compose -f docker-compose.prod.yml"
$P stop backend
$P cp usecta.dump postgres:/tmp/usecta.dump
$P exec postgres sh -c 'psql -U spmc -d spmc_tender -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;" \
  && pg_restore -U spmc -d spmc_tender --no-owner /tmp/usecta.dump'
$P start backend
rm usecta.dump
```

(Rehearsed locally: tenders, prices, items, users and the price benchmarks all come
across; the backend applies any newer migrations on start.)

## 7. Staff accounts

Create real accounts, then disable the old development admin. Passwords are typed at a
hidden prompt:

```bash
P="docker compose -f docker-compose.prod.yml"
$P exec backend python -m app.manage add-staff pavith@usecta.com "Pavith" admin
$P exec backend python -m app.manage add-staff nayantha@usecta.com "Nayantha" admin
$P exec backend python -m app.manage disable admin@spmc.local
$P exec backend python -m app.manage list
```

Remove test suppliers from **Supplier Portal → Suppliers** (Block), or ask for them to be
deleted.

## 8. Backups

```bash
sudo mkdir -p /var/backups/usecta
sudo crontab -e
# add (server clock is UTC; 18:00 UTC Saturday = 23:30 Saturday in Sri Lanka):
0 18 * * 6 bash /opt/usecta/deploy/backup.sh >> /var/log/usecta-backup.log 2>&1
```

Every Saturday night: a database dump + the uploaded files, kept 56 days (the last 8) in
`/var/backups/usecta`.
Run it once by hand (`sudo bash /opt/usecta/deploy/backup.sh`) and check the files appear.
*Next step:* copy them off the server to Oracle Object Storage (20 GB free) so a lost VM
doesn't mean lost data.

**Restore** a backup: same commands as step 6, using `db_<date>.dump`; uploaded files:
`$P run --rm --no-deps -v /var/backups/usecta:/backup --entrypoint tar backend xzf /backup/uploads_<date>.tar.gz -C /app`.

## Updating to a new version

**Automatic:** every push to `main` runs `.github/workflows/deploy.yml`: quick checks, then
GitHub builds the backend and frontend images and stores them on ghcr.io, tagged with the commit
id. Then it connects to the server and runs `deploy/deploy.sh` (git pull, download the images,
restart what changed, health check). The server builds nothing. Progress is under the repo's
**Actions** tab. If a build or download fails, the running site stays as it was. Database changes
are applied automatically when the backend starts.

The server downloads with a token that GitHub creates for each update and that ends with it, so
no registry password is stored.

**Try a change without touching the live site:** Actions → Deploy → **Run workflow**, and pick a
branch other than `main`. It checks and builds only.

**Go back to an earlier version:** Actions → Deploy → **Run workflow** on `main`, with the full
commit id of a version GitHub has built. Don't go back past a database change (a new file in
`backend/app/alembic/versions`): the older backend would not start.

One-time setup:

1. On the server, create a key that can *only* run the deploy script:
   ```bash
   ssh-keygen -t ed25519 -N "" -C github-actions-deploy -f ~/ci_deploy_key
   echo "restrict,command=\"bash $HOME/usecta-app/deploy/deploy.sh\" $(cat ~/ci_deploy_key.pub)" >> ~/.ssh/authorized_keys
   cat ~/ci_deploy_key                                                   # -> secret DEPLOY_SSH_KEY
   echo "<SERVER_IP> $(cut -d' ' -f1,2 /etc/ssh/ssh_host_ed25519_key.pub)"  # -> secret DEPLOY_KNOWN_HOSTS
   ```
2. GitHub → repo → Settings → Secrets and variables → Actions → **New repository secret**:
   `DEPLOY_HOST` (server IP), `DEPLOY_SSH_KEY`, `DEPLOY_KNOWN_HOSTS`.
3. Delete the private key from the server: `rm ~/ci_deploy_key ~/ci_deploy_key.pub`.
4. Test: repo → Actions → Deploy → **Run workflow**.

**By hand, if GitHub can't build:** `bash deploy/deploy.sh` in the repo folder on the server. This
builds on the server itself, which takes about 20 minutes and slows the portal meanwhile.

## Ask assistant (Gemini key)

1. Create an API key at aistudio.google.com/apikey. It is free while the project has no billing.
   Free use lets Google use the questions and matching records to improve its products, with human
   review; turning on billing for the project stops that. The key is the same either way.
2. On the server, in the repo folder: `nano .env`, add `GEMINI_API_KEY=<the key>`, save.
3. `docker compose -f docker-compose.prod.yml up -d backend` (restarts only the backend).

To switch it off, empty the value and repeat step 3.

## Monitoring

Add a free monitor (e.g. UptimeRobot) for `https://portal.usecta.com/health`; it emails
you if the site stops answering. Logs: `docker compose -f docker-compose.prod.yml logs -f backend`.
