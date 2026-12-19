# Hosting

Live at **https://99-81-12-165.sslip.io**. It runs on one AWS Lightsail server
(`higherorlower`, eu-west-1, `micro_3_0`, about $7/month) with a static IP
`99.81.12.165`. Docker Compose runs three containers:

- `app`: the game (Express + WebSockets), built from this repo
- `mongo`: MongoDB 7, data kept in the `mongo-data` volume, not reachable from the internet
- `caddy`: HTTPS (Let's Encrypt, renews itself) and the proxy for `/ws`

The repo is checked out on the server at `/opt/higher-or-lower`. `SITE_HOST` is set
in `deploy/.env` on the server.

## Ship an update

Push your changes, then:

```bash
ssh ubuntu@99.81.12.165 'cd /opt/higher-or-lower && git pull && cd deploy && sudo docker compose up -d --build'
```

## Logs and status

```bash
ssh ubuntu@99.81.12.165 'cd /opt/higher-or-lower/deploy && sudo docker compose ps && sudo docker compose logs --tail 50 app'
```

## Use your own domain

Point the domain's DNS A record at `99.81.12.165`, then on the server set
`SITE_HOST=your-domain.com` in `deploy/.env` and run
`sudo docker compose up -d`. Caddy gets the certificate by itself.

## Stop paying

Delete the instance and release the static IP in the Lightsail console, or run:

```bash
aws lightsail delete-instance --instance-name higherorlower --region eu-west-1
aws lightsail release-static-ip --static-ip-name higherorlower-ip --region eu-west-1
```

This also deletes all players and games.

## Automatic deploys

Every push to `redesign/card-table-ui` runs the tests in GitHub Actions and, if they pass,
deploys that commit (`.github/workflows/test-and-deploy.yml`). The Action signs in with its
own deploy key, which the server's `~ubuntu/.ssh/authorized_keys` locks to
`deploy/ci-deploy.sh`: it can deploy a commit from the branch and nothing else.

To stop automatic deploys, delete the `DEPLOY_HOST` secret in the repository settings (the
Action then skips deploying), or remove the `higher-or-lower-ci-deploy` line from the
server's `authorized_keys` to revoke the key entirely.
