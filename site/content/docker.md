# Install with Docker

Whispmind runs in **one container** (the API and the web interface), with no database server or Redis next to it.
The image is published for amd64 and arm64:

```text
ghcr.io/mxmahmoud/whispmind
```

| Tag | What it is |
| --- | --- |
| `latest` | The last release. |
| `x.y.z`, `x.y` | A precise version, or the last patch of a minor version: use one to choose when you update. |
| `edge-<commit>` | An image built by hand from unreleased code, to try what's coming. Not for data you care about. |

## With Docker Compose

This is the recommended way. In an empty folder:

```bash
curl -O https://raw.githubusercontent.com/mxmahmoud/whispmind/main/docker-compose.yml
curl -o .env https://raw.githubusercontent.com/mxmahmoud/whispmind/main/.env.example
```

Then fill in `.env`:

```bash
# A random string of at least 16 characters, generated once and kept.
#   Linux, macOS:  openssl rand -hex 32
#   Windows (PowerShell):  -join ((1..32) | % { '{0:x2}' -f (Get-Random -Max 256) })
APP_SECRET=

# The address where you open Whispmind, without a trailing /.
APP_URL=http://localhost:3000

TZ=Europe/Paris
```

And start it:

```bash
docker compose up -d
```

Open `APP_URL` in the browser to create the administrator account.

> **Keep `APP_SECRET`.** It encrypts the secrets stored in the database (single sign-on, e-mail, backups, plugin
> accounts) and signs sessions. Changing it later means typing those secrets again.

## With docker run

```bash
docker run -d --name whispmind --restart unless-stopped \
  -p 3000:3000 \
  -e APP_URL=http://localhost:3000 \
  -e APP_SECRET=$(openssl rand -hex 32) \
  -e TZ=Europe/Paris \
  -v whispmind-data:/data \
  ghcr.io/mxmahmoud/whispmind:latest
```

Note the generated `APP_SECRET` (`docker inspect whispmind` shows it): the same one must be given again when the
container is recreated.

## Where the data lives

Everything is in the folder mounted on `/data`: the SQLite database (`nootion.db`, a name kept for compatibility),
attached files, profile pictures and plugins. **Backing up Whispmind is backing up this folder.**

The compose file keeps it in a named Docker volume, `whispmind-data`. To use a folder of the host instead, which is
easier to back up, replace the volume with a path:

```yaml
    volumes:
      - /path/to/whispmind-data:/data
```

The container runs as UID 1000: give it the folder (`chown -R 1000:1000 /path/to/whispmind-data`), or run it as the
folder's owner with `user: "UID:GID"`.

Administrators can also download a full backup, or set automatic backups to a folder or a WebDAV share such as
Nextcloud, from Administration. See [backups in the deployment reference](../../docs/DEPLOYMENT.md#deploying-whispmind).

## On a NAS

Any NAS that runs Docker containers works, TrueNAS SCALE, Synology and Unraid included: create a dataset or a shared
folder for the data, give it to UID 1000 (or set `user:`), and install the compose file above through the NAS's
interface ("Install via YAML" on TrueNAS, "Project" in Synology's Container Manager).

## HTTPS and a domain name

To reach Whispmind from outside, or to install it as an app on a phone, put it behind an HTTPS reverse proxy (Caddy,
Nginx Proxy Manager, Traefik, or a Tailscale or Cloudflare tunnel) and set `APP_URL` to the `https://…` address.
The proxy must let **WebSockets** through on `/collab`, used by real-time editing.
The [deployment reference](../../docs/DEPLOYMENT.md#securing-your-instance) gives examples for Caddy and Nginx.

## Updating

```bash
docker compose pull && docker compose up -d
```

Database migrations run by themselves at startup. Back up the data folder before a major update and read the
[changelog](../../CHANGELOG.md). To have administrators see a notice in Administration when a new release is out, turn
that on in Administration › Security (off by default: the server contacts no one to look for updates); see the
[deployment reference](../../docs/DEPLOYMENT.md#being-told-of-new-versions).

## Coming from Nootion

Whispmind starts on a Nootion data folder as it is. Keep `APP_SECRET`, the `FILES_S3_*` settings and the backup
destination as they are, and keep the existing volume: Whispmind's compose file names it `whispmind-data`, where
Nootion's said `nootion-data`. [Upgrading from Nootion](../../docs/DEPLOYMENT.md#upgrading-from-nootion) gives the
steps.

## Going further

The [deployment reference](../../docs/DEPLOYMENT.md) covers every variable, security, attached files in S3-compatible
storage, single sign-on, passkeys, e-mail, imports and the activity log.
