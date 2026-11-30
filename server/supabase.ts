import { createClient, SupabaseClient } from '@supabase/supabase-js';
import type { UserAccount } from './types.ts';

let supabaseAdminClient: SupabaseClient | null = null;
let supabasePublicClient: SupabaseClient | null = null;

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.SUPABASE_URL &&
      process.env.SUPABASE_SERVICE_ROLE_KEY &&
      process.env.SUPABASE_ANON_KEY &&
      process.env.SUPABASE_URL.startsWith('http')
  );
}

export function getSupabaseAdmin(): SupabaseClient | null {
  if (!isSupabaseConfigured()) {
    return null;
  }
  if (!supabaseAdminClient) {
    supabaseAdminClient = createClient(
      process.env.SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      }
    );
  }
  return supabaseAdminClient;
}

export function getSupabasePublic(): SupabaseClient | null {
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_ANON_KEY) {
    return null;
  }
  if (!supabasePublicClient) {
    supabasePublicClient = createClient(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_ANON_KEY,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      }
    );
  }
  return supabasePublicClient;
}

export async function createSupabaseAccount(user: UserAccount, password: string): Promise<string> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    throw new Error('Supabase n’est pas configuré. Vérifiez SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY.');
  }

  const { data, error } = await supabase.auth.admin.createUser({
    email: user.email,
    password,
    email_confirm: true,
    user_metadata: {
      full_name: user.fullName,
      username: user.username,
      is_master_admin: user.isMasterAdmin,
      ayih_platform_account: true,
    },
  });
  if (error || !data.user) {
    throw new Error(error?.message || 'Supabase Auth n’a pas retourné le compte créé.');
  }

  const accountId = data.user.id;
  const { error: profileError } = await supabase.from('profiles').upsert({
    id: accountId,
    username: user.username,
    email: user.email,
    full_name: user.fullName,
    job_title: user.jobTitle,
    status: user.status,
    must_change_password: user.mustChangePassword,
    is_master_admin: user.isMasterAdmin,
    ai_enabled: user.aiEnabled,
    module_access: user.moduleAccess,
    operational_permissions: user.operationalPermissions,
  });

  if (profileError) {
    const { error: cleanupError } = await supabase.auth.admin.deleteUser(accountId);
    const cleanupMessage = cleanupError ? ` Le compte Auth doit être supprimé manuellement (${cleanupError.message}).` : '';
    throw new Error(`Impossible d’enregistrer le profil Supabase : ${profileError.message}.${cleanupMessage}`);
  }

  return accountId;
}

export async function syncSupabaseAccount(user: UserAccount): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    throw new Error('Supabase n’est pas configuré.');
  }

  const { error: authError } = await supabase.auth.admin.updateUserById(user.id, {
    email: user.email,
    email_confirm: true,
    user_metadata: {
      full_name: user.fullName,
      username: user.username,
      is_master_admin: user.isMasterAdmin,
      ayih_platform_account: true,
    },
  });
  if (authError) {
    throw new Error(`Impossible de mettre à jour le compte Supabase Auth : ${authError.message}`);
  }

  const { error: profileError } = await supabase.from('profiles').upsert({
    id: user.id,
    username: user.username,
    email: user.email,
    full_name: user.fullName,
    job_title: user.jobTitle,
    status: user.status,
    must_change_password: user.mustChangePassword,
    is_master_admin: user.isMasterAdmin,
    ai_enabled: user.aiEnabled,
    module_access: user.moduleAccess,
    operational_permissions: user.operationalPermissions,
  });
  if (profileError) {
    throw new Error(`Impossible de mettre à jour le profil Supabase : ${profileError.message}`);
  }
}

export async function updateSupabasePassword(userId: string, password: string): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    throw new Error('Supabase n’est pas configuré.');
  }
  const { error } = await supabase.auth.admin.updateUserById(userId, { password });
  if (error) {
    throw new Error(`Impossible de mettre à jour le mot de passe Supabase : ${error.message}`);
  }
}
