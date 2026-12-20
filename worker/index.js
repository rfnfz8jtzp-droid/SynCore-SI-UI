// Minimal SynCore-SI Bridge Worker
// Deploy with: wrangler deploy
// Set ACCESS_TOKEN secret: wrangler secret put ACCESS_TOKEN

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") {
      return new Response(null, { headers: cors() });
    }

    const auth = request.headers.get("Authorization") || "";
    const token = auth.replace("Bearer ", "");
    if (token !== env.ACCESS_TOKEN) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { "Content-Type": "application/json", ...cors() } });
    }

    // Placeholder: Forward to bots or return status
    return new Response(JSON.stringify({
      status: "ok",
      message: "Bridge active. Bot forwarding will be connected next.",
      cycle: "pending"
    }), { headers: { "Content-Type": "application/json", ...cors() } });
  }
};

function cors() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type"
  };
}