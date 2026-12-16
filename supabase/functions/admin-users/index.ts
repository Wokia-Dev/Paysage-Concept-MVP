import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

type UserRole = 'admin' | 'chef_equipe' | 'ouvrier' | 'apprenti' | 'stagiaire';
const VALID_ROLES = new Set<UserRole>(['admin', 'chef_equipe', 'ouvrier', 'apprenti', 'stagiaire']);

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Méthode non autorisée.' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');

  if (!supabaseUrl || !serviceRoleKey || !anonKey) {
    return jsonResponse({ error: 'Configuration serveur Supabase incomplète.' }, 500);
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) {
    return jsonResponse({ error: 'En-tête Authorization manquant.' }, 401);
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });

  const {
    data: { user: caller },
    error: callerError,
  } = await userClient.auth.getUser();

  if (callerError || !caller) {
    return jsonResponse({ error: 'Session utilisateur invalide ou expirée.' }, 401);
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: callerProfile, error: callerProfileErr } = await adminClient
    .from('profiles')
    .select('id, role, is_active')
    .eq('id', caller.id)
    .single();

  if (callerProfileErr || !callerProfile || callerProfile.role !== 'admin' || callerProfile.is_active === false) {
    return jsonResponse(
      { error: 'Action réservée exclusivement à un administrateur actif.' },
      403
    );
  }

  let payload: Record<string, unknown>;
  try {
    payload = await req.json();
  } catch {
    return jsonResponse({ error: 'Corps JSON invalide.' }, 400);
  }

  const action = String(payload.action || '');

  if (action === 'create') {
    const email = String(payload.email || '').trim().toLowerCase();
    const nom = String(payload.nom || '').trim();
    const prenom = String(payload.prenom || '').trim();
    const telephone = payload.telephone ? String(payload.telephone).trim() : null;
    const role = String(payload.role || 'ouvrier') as UserRole;
    const creationMode = String(payload.creationMode || 'temp_password');
    const password = payload.password ? String(payload.password) : '';
    const heuresContrat = Number(payload.heures_contrat_hebdo ?? 35);

    if (!email || !nom || !prenom) {
      return jsonResponse({ error: 'Email, nom et prénom sont obligatoires.' }, 400);
    }
    if (!VALID_ROLES.has(role)) {
      return jsonResponse({ error: 'Rôle invalide.' }, 400);
    }
    if (!Number.isFinite(heuresContrat) || heuresContrat < 1 || heuresContrat > 60) {
      return jsonResponse({ error: 'Le contrat hebdomadaire doit être compris entre 1h et 60h.' }, 400);
    }
    if (creationMode === 'temp_password' && password.length < 8) {
      return jsonResponse({ error: 'Le mot de passe temporaire doit contenir au moins 8 caractères.' }, 400);
    }

    let createdUserId: string | null = null;

    if (creationMode === 'invite') {
      const { data: inviteData, error: inviteErr } = await adminClient.auth.admin.inviteUserByEmail(
        email,
        {
          data: { nom, prenom, role },
        }
      );
      if (inviteErr || !inviteData.user) {
        return jsonResponse({ error: inviteErr?.message || "Échec de l'envoi d'invitation." }, 400);
      }
      createdUserId = inviteData.user.id;
    } else {
      const { data: createData, error: createErr } = await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { nom, prenom, role },
      });
      if (createErr || !createData.user) {
        return jsonResponse({ error: createErr?.message || 'Échec de création du compte Auth.' }, 400);
      }
      createdUserId = createData.user.id;
    }

    const { data: profileRow, error: profileErr } = await adminClient
      .from('profiles')
      .upsert(
        {
          id: createdUserId,
          email,
          nom,
          prenom,
          telephone,
          role,
          heures_contrat_hebdo: heuresContrat,
          is_active: true,
          archived_at: null,
        },
        { onConflict: 'id' }
      )
      .select('*')
      .single();

    if (profileErr) {
      await adminClient.auth.admin.deleteUser(createdUserId).catch(() => {});
      return jsonResponse({ error: `Erreur création profil : ${profileErr.message}` }, 400);
    }

    return jsonResponse({ profile: profileRow, mode: creationMode });
  }

  if (action === 'set_active') {
    const profileId = String(payload.profileId || '');
    const isActive = Boolean(payload.isActive);

    if (!profileId) {
      return jsonResponse({ error: 'Identifiant salarié manquant.' }, 400);
    }
    if (profileId === caller.id && !isActive) {
      return jsonResponse({ error: 'Vous ne pouvez pas archiver votre propre compte administrateur.' }, 400);
    }

    const { error: authBanErr } = await adminClient.auth.admin.updateUserById(profileId, {
      ban_duration: isActive ? 'none' : '876000h',
    });

    if (authBanErr) {
      return jsonResponse({ error: `Erreur mise à jour Auth : ${authBanErr.message}` }, 400);
    }

    const { data: updatedProfile, error: updateErr } = await adminClient
      .from('profiles')
      .update({
        is_active: isActive,
        archived_at: isActive ? null : new Date().toISOString(),
      })
      .eq('id', profileId)
      .select('*')
      .single();

    if (updateErr) {
      return jsonResponse({ error: `Erreur mise à jour profil : ${updateErr.message}` }, 400);
    }

    return jsonResponse({ profile: updatedProfile });
  }

  if (action === 'update_profile') {
    const profileId = String(payload.profileId || '');
    const nom = String(payload.nom || '').trim();
    const prenom = String(payload.prenom || '').trim();
    const telephone = payload.telephone ? String(payload.telephone).trim() : null;
    const role = String(payload.role || '') as UserRole;
    const heuresContrat = Number(payload.heures_contrat_hebdo ?? 35);
    const newPassword = payload.newPassword ? String(payload.newPassword) : '';

    if (!profileId || !nom || !prenom || !VALID_ROLES.has(role)) {
      return jsonResponse({ error: 'Paramètres de mise à jour invalides.' }, 400);
    }
    if (!Number.isFinite(heuresContrat) || heuresContrat < 1 || heuresContrat > 60) {
      return jsonResponse({ error: 'Contrat hebdomadaire invalide (1 à 60h).' }, 400);
    }

    const authPatch: { user_metadata: Record<string, unknown>; password?: string } = {
      user_metadata: { nom, prenom, role },
    };
    if (newPassword) {
      if (newPassword.length < 8) {
        return jsonResponse({ error: 'Le nouveau mot de passe doit contenir au moins 8 caractères.' }, 400);
      }
      authPatch.password = newPassword;
    }

    const { error: authUpdateErr } = await adminClient.auth.admin.updateUserById(
      profileId,
      authPatch
    );
    if (authUpdateErr) {
      return jsonResponse(
        { error: `Erreur mise à jour Auth : ${authUpdateErr.message}` },
        400
      );
    }

    const { data: updatedProfile, error: updateErr } = await adminClient
      .from('profiles')
      .update({
        nom,
        prenom,
        telephone,
        role,
        heures_contrat_hebdo: heuresContrat,
      })
      .eq('id', profileId)
      .select('*')
      .single();

    if (updateErr) {
      return jsonResponse({ error: `Erreur mise à jour profil : ${updateErr.message}` }, 400);
    }

    return jsonResponse({ profile: updatedProfile });
  }

  return jsonResponse({ error: 'Action inconnue.' }, 400);
});
