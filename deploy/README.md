# PropertyLens | Phase 10.1 deployment runbook

Preparation only. Repository creation, push, paid infrastructure, credentials and deployment need subsequent approval. No local user records are part of the release.

## Private GitHub handoff

1. Confirm the owner and collaborators. Create an empty **private** repository named **PropertyLens** without initial files. Use an authenticated Git client with SSH or a credential manager. Never put a token in the URL.
2. From the project root use Git on PATH or the portable Git executable in .tools/git/cmd. Review the candidate list before adding anything. The scanner requires python-dotenv from requirements.txt. It checks known configured values and common patterns without echoing content. It cannot rule out every credential, personal document or ignored artifact.
3. After approval only, substitute OWNER and run from a clean shell. Stop on any error, unexpected file or finding. Do not force-add ignored files.

~~~sh
git status --short --untracked-files=all
git remote
python deploy/check_secrets.py
git add -- .env.example .gitignore .gitattributes README.md PROJECT_STATUS.md PHASE9_VERIFICATION.md backend frontend tests deploy launcher.py start.bat requirements.txt requirements-dev.txt data/.gitkeep reports/.gitkeep uploads/.gitkeep
git diff --cached --name-status
git diff --cached --check
python deploy/check_secrets.py
git commit -m "Initial private PropertyLens baseline"
python deploy/check_secrets.py
git remote add origin git@github.com:OWNER/PropertyLens.git
git push -u origin main
~~~

Keep bundles, local images, credentials, account data and backups out of Git. If a real credential is exposed, stop, revoke and rotate it before sharing. Review repository access and enable available secret scanning and branch protections.

## Ubuntu staging plan

Start with a single Ubuntu 24.04 LTS x86-64 EC2 host. A t3.medium (2 vCPU, 4 GiB RAM), 20 GiB encrypted system disk and separate 30 GiB encrypted gp3 data disk are a light-use starting estimate. Monitor memory, CPU credits, disk, backup growth and export latency under representative concurrency. Increase RAM to 8 GiB for larger workloads. Photos and retained replacements can dominate storage. Set usage alarms and agree retention and recovery objectives before upload. Review [instance specifications](https://docs.aws.amazon.com/ec2/latest/instancetypes/gp.html) and [volume retention](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/preserving-volumes-on-termination.html).

- Restrict HTTPS to trusted client networks for staging. Use Systems Manager or tightly restricted administrative SSH. Keep 8011 and 5181 closed externally. Permit outbound access only as needed. Use a least-privilege instance role, IMDSv2 and encrypted backups. Keep signup, guest APIs and AI use behind restricted access pending an abuse and privacy review.
- Use a dedicated DNS name. Obtain a certificate for it with a DNS challenge and a renewal mechanism before enabling the supplied HTTPS site. No public HTTP ingress is required for DNS validation.
- Install from trusted package sources. Run administrative steps as an administrator. Use a separate build identity and keep deployment directories read-only to the API and Nginx.

~~~sh
sudo apt update
sudo apt install python3.12-venv nginx fonts-dejavu-core sqlite3 ca-certificates
sudo useradd --system --home-dir /var/lib/propertylens --no-create-home --shell /usr/sbin/nologin propertylens
sudo install -d -m 0700 /etc/propertylens
sudo install -d -m 0755 /opt/propertylens/releases
~~~

## Durable state before first start

Attach a dedicated encrypted EBS volume with **DeleteOnTermination=false**. Verify the device identity, filesystem and UUID with lsblk -f. Provision ext4 only on confirmed empty storage. Never format an existing data volume. Mount by UUID in /etc/fstab, using the following format.

~~~text
UUID=REPLACE_WITH_VOLUME_UUID /var/lib/propertylens ext4 defaults,nodev,nosuid,noexec 0 2
~~~

Create the mount directory, mount it, verify the expected UUID with findmnt and check its contents. Only after verifying the mount and intended contents run the following commands.

~~~sh
sudo mountpoint -q /var/lib/propertylens && sudo chown propertylens:propertylens /var/lib/propertylens
sudo chmod 0700 /var/lib/propertylens
sudo -u propertylens touch /var/lib/propertylens/.propertylens-volume
~~~

The unit requires the mount and marker. Never create the marker automatically during deployments. The application initializes evidence.sqlite3 on first startup. Accounts, versions, processed photos, thumbnails and retained evidence are in SQLite. Keep the entire directory and sidecars together. Use one worker and one local filesystem. Do not put the database under the release, web root or a network share. Start with a fresh database unless a separate migration is authorized. Never copy personal Windows data into a staging environment.

## Build an immutable release

Use a reviewed commit in /opt/propertylens/releases/RELEASE_ID, substituting its actual identifier throughout. Use the final absolute path when creating the virtual environment. Provide a supported patched Node 22 release (22.16 or later in that line) and npm on the build host. Do not transfer Windows environments, node_modules or local dist. In a clean build shell with no backend secrets or .env files run the following commands.

~~~sh
cd /opt/propertylens/releases/RELEASE_ID
python3.12 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -m pip check
npm ci --prefix frontend
npm --prefix frontend run build
~~~

Supply VITE_MAP_PROVIDER=arcgis and VITE_ARCGIS_API_KEY through the build environment for a map-enabled release. Use only a separate browser key restricted to the approved HTTPS origin and required services. All VITE_ values are visible in JavaScript. Avoid logging them. For optional Google Maps use a separate restricted browser key and Map ID. Keep Esri attribution, temporary results and independently entered report details unchanged. Test map referrers, SDK loading, imagery, WebGL2 and manual entry on the final origin. Never serve the checkout or run Vite in production. Nginx needs traverse access to parent folders and read access only to frontend/dist. Record the tested Python dependency versions and artifact digest per release. Python requirements use ranges, so retain the tested release for rollback.

## Runtime and HTTPS

Create /etc/propertylens/backend.env as root, mode 0600. This example deliberately omits real credentials. Replace the origin with the exact HTTPS scheme and hostname without a trailing slash. Keep the Gemini and optional Google server keys empty until separately authorized. The application must have no checkout .env. Do not copy the Windows environment template over this file.

~~~ini
PROPERTYLENS_ORIGIN=https://propertylens.example.com
PROPERTYLENS_DATA_DIR=/var/lib/propertylens
GEMINI_API_KEY=
GOOGLE_MAPS_SERVER_API_KEY=
~~~

Set optional model, timeout, photo and font settings only as documented in README. Use a protected secret store and avoid shell history. Point /opt/propertylens/current at the approved release. Use these commands on first install.

~~~sh
sudo ln -s /opt/propertylens/releases/RELEASE_ID /opt/propertylens/current
cd /opt/propertylens/current
sudo install -m 0644 deploy/propertylens.service.example /etc/systemd/system/propertylens.service
sudo systemd-analyze verify /etc/systemd/system/propertylens.service
sudo systemctl daemon-reload
sudo systemctl enable --now propertylens
curl -fsS http://127.0.0.1:8011/api/health
sudo install -m 0644 deploy/nginx.conf.example /etc/nginx/sites-available/propertylens
~~~

Edit the installed Nginx file. Replace every domain, certificate path and the reserved example allowlist with approved values. Check the default site and other virtual hosts for unintended access. The example assumes direct connections to Nginx with no upstream load balancer. It preserves /api paths, overwrites forwarded headers and limits requests. Recheck proxy trust if topology changes. Restrict logs and temporary files. See [Nginx proxy settings](https://nginx.org/en/docs/http/ngx_http_proxy_module.html).

~~~sh
sudo ln -s /etc/nginx/sites-available/propertylens /etc/nginx/sites-enabled/propertylens
sudo nginx -t
sudo systemctl reload nginx
curl -fsS https://propertylens.example.com/api/health
~~~

Stop at any failed check. Test automated certificate renewal and reload. Validate TLS, Secure cookies, same-origin writes, cross-account denials, upload limits, auth throttling and downloads. Confirm SPA deep links and API docs disabled. Test CSP against ArcGIS, workers, fonts, images and optional Google services before enforcing. Enable HSTS only after HTTPS validation. Do not open public access until abuse controls, guest and registration policy, recovery, provider terms, costs and privacy are approved.

## Release verification, backups and rollback

Run the README regression commands in an isolated test checkout with synthetic credentials and a disposable data directory. The browser runner uses Edge and mocked Gemini. Check all 42 fields, independent name and address, both approval exports and historical versions. On staging use synthetic photos and manual review with keys disabled. Verify report IDs, approvals, photos and history after sign-out, service restart and host reboot. Validate font coverage with an actual PDF. Test that startup fails with the data volume unavailable on disposable staging only.

Before an update, drain traffic and stop propertylens. Confirm no open database users. Take an encrypted snapshot or offline copy of the **entire** data directory. Maintain scheduled protected backups with independent retention. Restore a copy on isolated storage and run the following check.

~~~sh
sqlite3 -readonly /RESTORED_COPY/evidence.sqlite3 'PRAGMA quick_check; PRAGMA foreign_key_check;'
~~~

Expect ok and no foreign-key rows. Check account, history and evidence counts, approved PDF/JSON and retained photos. Revoke restored sessions on the isolated recovery copy as described in README. Never overwrite the only good copy. Record the matching code release.

For upgrades, prepare a new release separately. With the service stopped, create a new temporary symlink alongside current, then use mv -T to atomically replace the current symlink. Never sync or clean /var/lib/propertylens during deployment. Start the unit and repeat checks before reopening traffic. For rollback stop the service, switch to the previous compatible release and verify. If schema recovery is necessary, preserve the failed state and restore a verified matching backup on a separate volume with explicit approval. Recheck mount UUID, marker, ownership and recovery point.
