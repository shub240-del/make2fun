# Private hosting and operation

## 1. Run and restrict the service

Keep a single long-running service. A static host, ordinary short-lived serverless function, or auto-sleep instance is not appropriate. Match state is held in RAM, so do not add worker replicas behind a load balancer or restart during a group’s match. Nothing persists across a server restart.

Docker Compose starts a non-root, read-only container and maps it only to the machine's loopback:

```sh
docker compose up -d --build
curl -fsS http://127.0.0.1:3000/healthz
```

This ZIP does not configure your network. Use a private VPN or a gateway with a real member allowlist. The gateway must authenticate **both HTTP and WebSocket upgrades**, proxy to the same service, and retain the public host/origin. Set a WebSocket idle timeout of at least 60 seconds. Do not log query strings, request bodies, or authentication headers. Never forward the game container's port directly to the internet.

A straightforward option is [Tailscale Serve](https://tailscale.com/docs/reference/tailscale-cli/serve) on your host, with the intended playtesters allowed by your network's access policy:

```sh
tailscale serve --bg 3000
tailscale serve status
# Substitute your exact Serve URL, without a trailing slash.
PUBLIC_ORIGIN=https://your-host.your-network.ts.net docker compose up -d
```

Only share the HTTPS URL after access verification. Do not use Tailscale Funnel. For a plain Node deployment, export `PUBLIC_ORIGIN` and use the local instructions in README. `PUBLIC_ORIGIN` is the canonical browser origin. Set it explicitly for remote use. If you move a Compose host port via `RELAY_PORT`, also update `PUBLIC_ORIGIN` to match the browser URL or leave it on your existing HTTPS origin. For localhost-only default Compose, open the `127.0.0.1` address.

## 2. Check access before inviting anyone

- From a device outside your authorized network, confirm it cannot load the game, call matchmaking or connect to the game socket.
- From one authorized phone on a different network, load the exact HTTPS address. Create a room, join with two more authorized browsers, and complete a match and rematch. A usable landing page alone does not prove the gateway passes WebSockets.
- Confirm `/healthz` returns a 200 and the expected release. Close and reopen a player tab. The same seat should reappear; refreshing must not reset the phase. Run the phone suspension checks in PLAYTEST.md.
- Send the invite privately and keep the host running for the session. A forwarded invite can admit another authorized visitor before the lobby locks.

## 3. Operate the release

- `PORT` defaults to `3000`; `HOST` defaults to `127.0.0.1` for Node. The container binds internally to `0.0.0.0`; Compose limits the host port to loopback.
- `MAX_ROOMS` defaults to `64`. For the first rollout, set it to four if running 30-person rooms; 64 is a configuration ceiling, not a capacity promise. Re-run the Classic and Relay load tests on the target CPU and network before raising it.
- `docker compose logs -f relay` shows JSON events for startup, room counts, match starts/completions, memory and shutdown. Business events omit captions, names and invite tokens. Configure short log retention at the host.
- Empty rooms expire after 10 minutes; an unclaimed reservation room expires after 15 seconds. Server readiness turns off on SIGTERM/SIGINT before it closes sockets. Existing matches do not transfer to another process.
- Save the prior ZIP locally. To roll back, stop assigning new rooms, let active matches finish, then rebuild the prior ZIP using its documented settings. Confirm readiness and an authenticated WebSocket join before reissuing invites. Old in-progress rooms cannot be recovered.
- The app does not automatically upload captions or PNGs. Group members can still copy or save what they see. Avoid sensitive or identifying text. This release is designed for known, invited groups, not open public matchmaking.

## Discovery, moderation and privacy

- Listing is opt-in per room and limited to the private host audience. The gateway must still cover `/api/rooms`, `/api/code/*`, `/matchmake/*`, static files and WebSocket upgrades. Do not re-use a public ingress for any of these routes.
- The short code is a convenience, not authentication. The gateway still controls who can reach the app. Keep unlisted codes and invite links within the group.
- The optional word filter is a short English blocklist, not a guarantee of family-safe content. Chat is kept in memory only. Removing a player ends that seat and blocks its rejoin token; it is not a durable ban of a person who still has gateway access. Use the gateway to revoke access if needed.
- Studio images are downscaled and re-encoded locally and are never uploaded. Collections can be removed or cleared with browser site data. Do not put sensitive or identifying captions in a room.
