/**
 * false: no login, the app opens straight to the Library (current setting,
 *        paired with supabase/migrations/0002_open_access.sql).
 * true:  owner password sign-in. Run supabase/later/0003_lock_to_owner.sql first.
 */
export const REQUIRE_LOGIN = false
