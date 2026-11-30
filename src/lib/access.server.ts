// Single-administrator access: the first Gmail + password ever entered becomes the only account.
export async function hasAdministrator(): Promise<boolean> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 1 });
  if (error) throw new Error("Não foi possível verificar o acesso");
  return data.users.length > 0;
}

export async function claimAdministrator(email: string, password: string): Promise<boolean> {
  if (await hasAdministrator()) return false;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error || !data.user) {
    console.error("administrator creation failed", error?.message);
    return false;
  }
  // After an access reset, the saved robot settings and logs follow the new administrator.
  const id = data.user.id;
  for (const table of ["bot_configs", "bot_logs"] as const) {
    const moved = await supabaseAdmin.from(table).update({ user_id: id }).neq("user_id", id);
    if (moved.error) console.error(`could not hand ${table} to the new administrator`, moved.error.message);
  }
  return true;
}
