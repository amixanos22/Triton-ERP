window.TRITON_CONTRACT = Object.freeze({
    tables: Object.freeze({
        tenants: "tenants",
        tenantMembers: "tenant_members",
        customers: "customers",
        products: "products",
        invoices: "invoices",
        transactions: "transactions",
        customerLedger: "customer_ledger",
        mydataSettings: "mydata_settings"
    }),
    columns: Object.freeze({
        tenantId: "tenant_id",
        afm: "afm",
        subscriptionExpires: "subscription_expires"
    }),
    rpc: Object.freeze({
        updateCustomerBalance: "update_customer_balance"
    }),
    storageKeys: Object.freeze({
        activeTenant: "triton_active_tenant",
        tenantSession: "tenant_session"
    })
});
