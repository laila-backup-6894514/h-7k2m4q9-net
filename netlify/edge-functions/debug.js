const TURSO_URL = "https://cropboard-abdo-exp.aws-us-west-2.turso.io";
const TURSO_TOKEN = "eyJhbGciOiJFZERTQSIsInR5cCI6IkpXVCJ9.eyJhIjoicnciLCJpYXQiOjE3OTc2MzYzNDgsImlkIjoiMDFhMjhiNzgtOWQwMS03MWUyLTkzN2EtZWY3MGIxMDMzYTc3Iiwia2lkIjoid3IxaXlYQjBpZkZYRHcwbEVIUzhwUTJhMnV3YU1RVng2bFpRVTVySU16NCIsInJpZCI6IjgyOWJlMWJkLTZmZWYtNDQ3Ni05OTc2LTdiYTI4ZWQ3YWEwNCJ9.FVfEQ2q6SfRKj39sd3DpHR8scFngVzY6IIEOI5hZnqM-0LWmpzyNFzYjWfM9PxC1_buJAcdp5IsHNeMgqtmRCw";
const t = (v) => ({ type: "text", value: v });
export default async () => {
  const since = new Date(Date.now() - 90 * 86400000).toISOString();
  const body = JSON.stringify({ requests: [{ type: "execute", stmt: { sql: "SELECT id FROM posts WHERE created_at >= ? LIMIT 1", args: [t(since)] } }, { type: "close" }] });
  let res = "n/a";
  try {
    const r = await fetch(TURSO_URL + "/v2/pipeline", { method: "POST", headers: { Authorization: "Bearer " + TURSO_TOKEN, "Content-Type": "application/json" }, body });
    res = r.status + " " + (await r.text()).slice(0, 200);
  } catch (e) { res = "fetch-error " + String(e); }
  return new Response(JSON.stringify({ body, res }), { headers: { "Content-Type": "application/json" } });
};
export const config = { path: "/api/debug" };
