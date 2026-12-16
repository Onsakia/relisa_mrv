#!/usr/bin/env bash
# One-time setup of a fresh Ubuntu 24.04 droplet for ReLISA MRV. Run as root:
#   bash server-setup.sh
# Installs Docker, opens only SSH/HTTP/HTTPS, adds 2 GB swap (the frontend build needs it on small droplets),
# and creates a 'deploy' user that GitHub Actions logs in as.
set -euo pipefail

apt-get update
apt-get -y upgrade
apt-get install -y ca-certificates curl git ufw

# Docker Engine + compose plugin (official repository)
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
chmod a+r /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
  > /etc/apt/sources.list.d/docker.list
apt-get update
apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin

# firewall: SSH, HTTP, HTTPS only
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable

# swap
if ! swapon --show | grep -q /swapfile; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

# deploy user (no password; SSH key only) that may run docker
id deploy >/dev/null 2>&1 || adduser --disabled-password --gecos "" deploy
usermod -aG docker deploy
install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
mkdir -p /opt/relisamrv && chown deploy:deploy /opt/relisamrv

echo "Done. Next: add the GitHub Actions public key to /home/deploy/.ssh/authorized_keys and clone the repo into /opt/relisamrv (see DEPLOY.md)."
