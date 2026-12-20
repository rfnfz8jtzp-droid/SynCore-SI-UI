# SynCore-SI UI (static frontend)

UI-only static frontend for the SynCore-SI browser chat. It contains no research data, ledgers or secrets.

- Opens behind an **Access Gate**. Live chat needs a Bridge Worker URL and an access token.
- The token is kept only in the browser (sessionStorage, or localStorage if "Remember on this device" is checked). No token, password or hash is stored in this repository.
- Live bot access requires a valid `UI_ACCESS_TOKEN`, verified **server-side** by the Cloudflare Worker. A 401 from the Worker locks the UI again.
- **Local Demo** shows sample data only and sends no requests to any bot.

Served by GitHub Pages at https://rfnfz8jtzp-droid.github.io/syncore-si-ui/
