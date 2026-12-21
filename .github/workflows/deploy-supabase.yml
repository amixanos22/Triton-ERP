import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const MYDATA_ENDPOINTS: Record<string, string> = {
  dev: "https://mydata-dev.rgpp.gr/myDATA/SendInvoices",
  prod: "https://mydatapi.aade.gr/myDATA/SendInvoices",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json; charset=utf-8",
    },
  });
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }

  try {
    if (req.method !== "POST") {
      return jsonResponse({ error: "Method not allowed" }, 405);
    }

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return jsonResponse({ error: "Missing Authorization header" }, 401);
    }

    const { invoice_id, tenant_id, xml } = await req.json();
    if (!invoice_id || !tenant_id || !xml) {
      return jsonResponse(
        { error: "invoice_id, tenant_id, and xml are required" },
        400
      );
    }

    const userClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: userData, error: userError } = await userClient.auth.getUser();
    if (userError || !userData.user) {
      return jsonResponse({ error: "Unauthorized" }, 401);
    }

    const userId = userData.user.id;
    const adminClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    const { data: member, error: memberError } = await adminClient
      .from("tenant_members")
      .select("tenant_id")
      .eq("tenant_id", tenant_id)
      .eq("user_id", userId)
      .maybeSingle();

    if (memberError || !member) {
      return jsonResponse({ error: "Forbidden for this tenant" }, 403);
    }

    const { data: invoice, error: invoiceError } = await adminClient
      .from("invoices")
      .select("id, tenant_id")
      .eq("id", invoice_id)
      .eq("tenant_id", tenant_id)
      .maybeSingle();

    if (invoiceError || !invoice) {
      return jsonResponse({ error: "Invoice not found for tenant" }, 404);
    }

    const { data: settings, error: settingsError } = await adminClient
      .from("tenant_mydata_settings")
      .select("mydata_user, mydata_env, mydata_subscription_key")
      .eq("tenant_id", tenant_id)
      .maybeSingle();

    if (settingsError || !settings) {
      return jsonResponse({ error: "myDATA settings not found" }, 400);
    }

    const env = (settings.mydata_env || "dev").toLowerCase();
    const endpoint = MYDATA_ENDPOINTS[env] ?? MYDATA_ENDPOINTS.dev;

    const aadeResponse = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/xml; charset=utf-8",
        "aade-user-id": settings.mydata_user,
        "ocp-apim-subscription-key": settings.mydata_subscription_key,
      },
      body: xml,
    });

    const responseXml = await aadeResponse.text();

    if (!aadeResponse.ok) {
      await adminClient
        .from("invoices")
        .update({
          mydata_status: "error",
          mydata_last_error: responseXml.slice(0, 1000),
        })
        .eq("id", invoice_id)
        .eq("tenant_id", tenant_id);

      return jsonResponse(
        { ok: false, status: aadeResponse.status, responseXml },
        502
      );
    }

    const markMatch = responseXml.match(/<mark>([^<]+)<\/mark>/i);
    const uidMatch = responseXml.match(/<uid>([^<]+)<\/uid>/i);
    const mark = markMatch?.[1] ?? null;
    const uid = uidMatch?.[1] ?? null;

    await adminClient
      .from("invoices")
      .update({
        mydata_status: "sent",
        mydata_mark: mark,
        mydata_uid: uid,
        mydata_last_error: null,
      })
      .eq("id", invoice_id)
      .eq("tenant_id", tenant_id);

    return jsonResponse({ ok: true, mark, uid, responseXml }, 200);
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : "Unexpected error" },
      500
    );
  }
});
