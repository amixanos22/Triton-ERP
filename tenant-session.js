function getSupabaseClient() {
    return (
        window.client ||
        window.supabaseClient ||
        window.sb ||
        window.supabase_client ||
        null
    );
}

async function waitForSupabaseClient(timeoutMs = 4000) {
    let client = getSupabaseClient();
    const start = Date.now();
    while (!client && Date.now() - start < timeoutMs) {
        await new Promise((r) => setTimeout(r, 100));
        client = getSupabaseClient();
    }
    if (client) window.client = client;
    return client;
}

function clearTenantState() {
    window.activeSession = null;
    window.activeUserId = null;
    window.activeTenantId = null;
    window.activeProfile = null;
    window.allCustomers = [];
}

async function resolveActiveSession(client) {
    if (!client?.auth?.getSession) return null;

    const { data, error } = await client.auth.getSession();
    if (error) {
        console.error("Σφάλμα ανάγνωσης session:", error.message);
        return null;
    }

    const session = data?.session || null;
    const user = session?.user || null;
    if (!user) return null;

    const tenantId =
        user.user_metadata?.tenant_id ||
        user.app_metadata?.tenant_id ||
        user.id;

    window.activeSession = session;
    window.activeUserId = user.id;
    window.activeTenantId = tenantId;

    return { session, user, tenantId };
}

async function fetchTenantProfile(client, ctx) {
    const queries = [
        () => client.from("profiles").select("*").eq("id", ctx.user.id).limit(1),
        () => client.from("profiles").select("*").eq("tenant_id", ctx.tenantId).limit(1)
    ];

    for (const runQuery of queries) {
        const { data, error } = await runQuery();
        if (!error && data?.[0]) return data[0];
    }
    return null;
}

async function loadTenantCustomers(client, tenantId) {
    const { data, error } = await client
        .from("customers")
        .select("*")
        .eq("tenant_id", tenantId)
        .order("name", { ascending: true });

    if (error) {
        console.error("Σφάλμα φόρτωσης πελατών:", error.message);
        return [];
    }
    return data || [];
}

async function initTenantSession(options = {}) {
    if (window.__tritonInitPromise) {
        return window.__tritonInitPromise;
    }

    const {
        requireAuth = true,
        loadCustomers = true,
        loginUrl = "./login.html"
    } = options;

    window.__tritonInitPromise = (async () => {
        const client = await waitForSupabaseClient();
        if (!client) {
            console.error("Supabase client missing!");
            return null;
        }

        const ctx = await resolveActiveSession(client);
        if (!ctx) {
            clearTenantState();
            if (requireAuth && !window.location.pathname.endsWith("login.html")) {
                window.location.replace(loginUrl);
            }
            return null;
        }

        const profile = await fetchTenantProfile(client, ctx);
        window.activeProfile = profile;
        if (profile && typeof hydrateTenantProfileUI === "function") {
            hydrateTenantProfileUI(profile);
        }

        if (loadCustomers) {
            window.allCustomers = await loadTenantCustomers(client, ctx.tenantId);
        } else {
            window.allCustomers = [];
        }

        if (client.auth.onAuthStateChange && !window.__tritonAuthListenerBound) {
            window.__tritonAuthListenerBound = true;
            client.auth.onAuthStateChange(async (event, session) => {
                if (event === "SIGNED_OUT" || !session?.user) {
                    clearTenantState();
                    if (requireAuth && !window.location.pathname.endsWith("login.html")) {
                        window.location.replace(loginUrl);
                    }
                    return;
                }

                if (event === "SIGNED_IN") {
                    const prevUserId = window.activeUserId;
                    if (prevUserId !== session.user.id) {
                        await initTenantSession(options);
                    }
                }
            });
        }

        return ctx;
    })();

    try {
        return await window.__tritonInitPromise;
    } finally {
        window.__tritonInitPromise = null;
    }
}

(function autoInitTenantSession() {
    const page = (window.location.pathname.split("/").pop() || "index.html").toLowerCase();

    if (page === "login.html") return;
    if (page === "index.html") return;

    const customerPages = new Set([
        "invoice.html",
        "credit-invoice.html",
        "deltio.html",
        "eispraxi.html",
        "pliromi.html",
        "proxedio.html"
    ]);

    const options = {
        requireAuth: true,
        loadCustomers: customerPages.has(page),
        loginUrl: "./login.html"
    };

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", () => {
            initTenantSession(options);
        });
    } else {
        initTenantSession(options);
    }
})(); 
