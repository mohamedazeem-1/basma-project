#!/bin/sh
# Gets a fresh Ubuntu server ready for Basma: Docker with Compose, a firewall that lets in only
# SSH and the website, swap so the build does not run out of memory, and automatic security
# updates. Safe to run again. Run it as root (or with sudo) once, right after buying the server:
#
#   sudo sh deploy/prepare-server.sh
set -eu

if [ "$(id -u)" -ne 0 ]; then
  echo "Run it as root: sudo sh deploy/prepare-server.sh" >&2
  exit 1
fi
. /etc/os-release
case "${ID:-}" in
  ubuntu|debian) ;;
  *) echo "This script is for Ubuntu or Debian; this server runs ${PRETTY_NAME:-something else}." >&2; exit 1 ;;
esac

export DEBIAN_FRONTEND=noninteractive
echo "== Updating the system"
apt-get update -q
apt-get upgrade -yq
apt-get install -yq ca-certificates curl git openssl ufw unattended-upgrades

echo "== Docker"
if docker compose version >/dev/null 2>&1; then
  echo "Docker with Compose is already installed."
else
  # Docker's own packages; Ubuntu's docker.io can lack the Compose plugin.
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL "https://download.docker.com/linux/$ID/gpg" -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/$ID ${VERSION_CODENAME} stable" > /etc/apt/sources.list.d/docker.list
  apt-get update -q
  apt-get install -yq docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
# Containers' logs would otherwise grow until the disk is full.
if [ ! -f /etc/docker/daemon.json ]; then
  mkdir -p /etc/docker
  printf '{\n  "log-driver": "local",\n  "log-opts": { "max-size": "20m", "max-file": "5" }\n}\n' > /etc/docker/daemon.json
fi
if command -v systemctl >/dev/null 2>&1 && [ -d /run/systemd/system ]; then
  systemctl enable --now docker
  systemctl restart docker
fi

echo "== Swap"
# Building the website needs about 2 GB of memory; swap keeps a 2-4 GB server from failing.
if [ "$(swapon --show --noheadings 2>/dev/null | wc -l)" -eq 0 ]; then
  if fallocate -l 2G /swapfile 2>/dev/null || dd if=/dev/zero of=/swapfile bs=1M count=2048 status=none; then
    chmod 600 /swapfile
    if mkswap /swapfile >/dev/null && swapon /swapfile; then
      grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
      echo "2 GB of swap added."
    else
      rm -f /swapfile
      echo "This server does not allow swap; skipped."
    fi
  fi
else
  echo "Swap is already on."
fi

echo "== Firewall"
# Only SSH and the website. The database has no published port, so it is never reachable.
SSH_PORT="$(sshd -T 2>/dev/null | awk '$1 == "port" { print $2; exit }')"
ufw allow "${SSH_PORT:-22}/tcp" >/dev/null
ufw allow 80/tcp >/dev/null
ufw allow 443/tcp >/dev/null
ufw allow 443/udp >/dev/null
ufw --force enable >/dev/null 2>&1 || echo "The firewall could not start here (normal inside a container)."

echo "== Automatic security updates"
printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' > /etc/apt/apt.conf.d/20auto-upgrades

cat <<TEXT

The server is ready. Docker: $(docker --version 2>/dev/null || echo 'installed')
Ports open: ${SSH_PORT:-22} (SSH), 80 and 443 (website).

Next, in the basma folder:
  sh deploy/setup.sh
  docker compose -f docker-compose.prod.yml --env-file deploy/.env up -d --build
TEXT
