// Public connection settings only. Never put service_role / sb_secret keys here.
// Setup: ../docs/accounts.md in the source project.
export const authConfig = Object.freeze({
    supabaseUrl: "https://ddvntwdlhncuvfqkstrp.supabase.co",
    // Used when the site is opened from this origin (the mirror for Russia).
    proxiedSupabaseUrl: "https://deadspark-api.duckdns.org/supabase",
    publishableKey: "sb_publishable_FuIqKFldmgjOKUVdj66HfQ_l7GkyEay",
});
