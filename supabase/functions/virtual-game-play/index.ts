import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "https://raafet54-crypto.github.io",
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};
const respond = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

function randomUnit(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;
}
function isUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return respond({ error: "method_not_allowed" }, 405);
  const origin = req.headers.get("origin");
  if (origin && origin !== "https://raafet54-crypto.github.io") return respond({ error: "origin_not_allowed" }, 403);

  const authorization = req.headers.get("authorization") || "";
  if (!authorization.startsWith("Bearer ")) return respond({ error: "login_required" }, 401);

  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anon || !service) return respond({ error: "server_configuration_missing" }, 503);

  const userClient = createClient(url, anon, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const serviceClient = createClient(url, service, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    const { data: authData, error: authError } = await userClient.auth.getUser();
    if (authError || !authData.user) return respond({ error: "invalid_session" }, 401);

    const body = await req.json().catch(() => null);
    if (!body || !isUuid(body.request_id)) return respond({ error: "valid_request_id_required" }, 400);
    const game = String(body.game || "");
    const stake = Number(body.stake);
    if (!["roulette", "crash"].includes(game)) return respond({ error: "unsupported_game" }, 400);
    if (!Number.isSafeInteger(stake) || stake < 1 || stake > 10000) return respond({ error: "invalid_stake" }, 400);

    const pick = game === "roulette" ? Number(body.pick) : null;
    const target = game === "crash" ? Number(body.cashout_at) : null;
    if (game === "roulette") {
      if (pick === null || !Number.isInteger(pick) || pick < 0 || pick > 36)
        return respond({ error: "pick_must_be_0_to_36" }, 400);
    }
    if (game === "crash") {
      if (target === null || !Number.isFinite(target) || target < 1.01 || target > 10)
        return respond({ error: "cashout_target_must_be_1_01_to_10" }, 400);
    }

    // The database serializes requests per wallet and returns the stored round on replay.
    // A retry may calculate a different random outcome here; the first committed result wins.
    let result: Record<string, unknown>;
    let payout = 0;
    if (game === "roulette") {
      const winningNumber = Math.floor(randomUnit() * 37);
      const won = pick === winningNumber;
      payout = won ? stake * 35 : 0;
      result = { winning_number: winningNumber, selected_number: pick, won, multiplier: won ? 35 : 0 };
    } else {
      const crashPoint = Math.max(1, Math.floor((1 / Math.max(0.0001, 1 - randomUnit())) * 100) / 100);
      const won = crashPoint >= target;
      payout = won ? Math.floor(stake * target) : 0;
      result = { crash_point: crashPoint, cashout_at: target, won, multiplier: won ? target : 0 };
    }

    const { data: settlement, error: settlementError } = await serviceClient.rpc("settle_virtual_game_round", {
      p_user_id: authData.user.id,
      p_request_id: body.request_id,
      p_game_key: game === "roulette" ? "ocean-roulette" : "ocean-crash",
      p_stake: stake,
      p_payout: payout,
      p_result: result,
    });
    if (settlementError) {
      const message = settlementError.message || "settlement_failed";
      const status = message.includes("Insufficient") ? 409 :
        message.includes("Active player") ? 403 :
        message.includes("Service role") ? 503 : 400;
      return respond({ error: message }, status);
    }

    return respond({
      success: true,
      game,
      request_id: body.request_id,
      round_id: settlement.round_id,
      stake,
      payout: settlement.payout,
      balance: settlement.balance,
      result: settlement.result,
      replayed: settlement.replayed,
      demo_only: true,
    });
  } catch (error) {
    return respond({ error: error instanceof Error ? error.message : "unexpected_error" }, 500);
  }
});
