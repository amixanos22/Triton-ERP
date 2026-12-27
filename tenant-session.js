 const TRITON_DEFAULT_SUPABASE_URL = "https://pizzmcznytsfqlxnttbv.supabase.co";
const TRITON_DEFAULT_SUPABASE_ANON_KEY =
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBpenptY3pueXRzZnFseG50dGJ2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzI0ODE0NzksImV4cCI6MjA4ODA1NzQ3OX0.Dl9PiyYJJ0mYarO11PyXBlH0GN014FfPVh8g_luhKwI";

// Τίτλος: Εύρεση ή δημιουργία Supabase client
// Τι κάνει: Ελέγχει γνωστά aliases σε window/parent, καλεί getSbClient() αν υπάρχει και δημιουργεί client από το SDK ως έσχατη λύση.
function getSupabaseClient() {
    const isClient = (c) => Boolean(c && typeof c.from === "function" && c.auth);

    const direct =
        window.client ||
        window.supabaseClient ||
        window.sb ||
        window.supabase_client ||
        window.tritonSupabase ||
        window._supabase ||
        null;

    if (isClient(direct)) {
        window.client = direct;
        window.supabaseClient = direct;
        window.sb = direct;
        return direct;
    }

    for (const getter of [window.getSbClient, window.parent?.getSbClient]) {
        if (typeof getter === "function") {
            try {
                const resolved = getter();
                if (isClient(resolved)) {
                    window.client = resolved;
                    window.supabaseClient = resolved;
                    window.sb = resolved;
                    return resolved;
                }
            } catch (_) {}
        }
    }

    const parentClient =
        window.parent?.client ||
        window.parent?.supabaseClient ||
        window.parent?.sb ||
        null;

    if (isClient(parentClient)) {
        window.client = parentClient;
        window.supabaseClient = parentClient;
        window.sb = parentClient;
        return parentClient;
    }

    const sdk = window.supabase || window.parent?.supabase || null;
    if (sdk && typeof sdk.createClient === "function") {
        const url =
            window.TRITON_SUPABASE_URL ||
            window.parent?.TRITON_SUPABASE_URL ||
            TRITON_DEFAULT_SUPABASE_URL;
        const key =
            window.TRITON_SUPABASE_ANON_KEY ||
            window.parent?.TRITON_SUPABASE_ANON_KEY ||
            TRITON_DEFAULT_SUPABASE_ANON_KEY;

        const created = sdk.createClient(url, key, {
            auth: { persistSession: true, autoRefreshToken: true }
        });
        window.client = created;
        window.supabaseClient = created;
        window.sb = created;
        return created;
    }

    return null;
}

// Τίτλος: Αναμονή Supabase client
// Τι κάνει: Περιμένει μέχρι να γίνει διαθέσιμος ο client (ή να λήξει το timeout) και τον αποθηκεύει στο window.client.
async function waitForSupabaseClient(timeoutMs = 5000) {
    let client = getSupabaseClient();
    const start = Date.now();
    while (!client && Date.now() - start < timeoutMs) {
        await new Promise((r) => setTimeout(r, 100));
        client = getSupabaseClient();
    }
    if (client) window.client = client;
    return client;
}

// Τίτλος: Καθαρισμός κατάστασης tenant
// Τι κάνει: Μηδενίζει το session, τον χρήστη, το tenant_id, το προφίλ και τη λίστα πελατών στο window.
function clearTenantState() {
    window.activeSession = null;
    window.activeUserId = null;
    window.activeTenantId = null;
    window.activeProfile = null;
    window.allCustomers = [];
}

// Τίτλος: Επίλυση ενεργού session
// Τι κάνει: Διαβάζει το session από το Supabase Auth και εξάγει userId και tenantId.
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

// Τίτλος: Ανάκτηση προφίλ tenant
// Τι κάνει: Φέρνει την εγγραφή προφίλ από το Supabase είτε με id χρήστη είτε με tenant_id.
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

// Τίτλος: Φόρτωση πελατών tenant
// Τι κάνει: Επιστρέφει ταξινομημένη τη λίστα πελατών που ανήκουν στο ενεργό tenant_id.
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

// Τίτλος: Αρχικοποίηση session tenant
// Τι κάνει: Συντονίζει auth έλεγχο, φόρτωση προφίλ/UI, πελάτες και listener αλλαγής κατάστασης σύνδεσης.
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

// Τίτλος: Αυτόματη εκκίνηση session ανά σελίδα
// Τι κάνει: Επιλέγει παραμέτρους ανά σελίδα (π.χ. φόρτωση πελατών σε invoice.html) και καλεί initTenantSession.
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
