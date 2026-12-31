import {
  invalidSecretKeyMessage,
  isInvalidApiKeyError,
  requireActiveSuperadmin,
} from '../../../../../lib/supabaseAdminAuth';

const BAN_DURATION = '876000h'; // ~100 years

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const profileId = req.query.id;
  const action = req.body?.action;
  const hasExplicitBool = typeof req.body?.is_active === 'boolean';

  if (typeof profileId !== 'string' || !profileId) {
    return res.status(400).json({ error: 'A valid profile ID is required' });
  }

  let nextActive;
  let nextStatus;
  if (action === 'approve' || action === 'unblock') {
    nextActive = true;
    nextStatus = 'active';
  } else if (action === 'block') {
    nextActive = false;
    nextStatus = 'blocked';
  } else if (hasExplicitBool) {
    nextActive = req.body.is_active;
    nextStatus = nextActive ? 'active' : 'blocked';
  } else {
    return res.status(400).json({ error: "Specify action ('approve', 'block', 'unblock') or is_active" });
  }

  try {
    const auth = await requireActiveSuperadmin(req, res);
    if (!auth) return;
    const { user, adminClient } = auth;

    if (profileId === user.id && !nextActive) {
      return res.status(400).json({ error: 'You cannot block your own superadmin account' });
    }

    const { data: targetProfile, error: targetError } = await adminClient
      .from('profiles')
      .select('id, is_active, account_status')
      .eq('id', profileId)
      .maybeSingle();

    if (targetError) {
      return res.status(500).json({
        error: isInvalidApiKeyError(targetError)
          ? invalidSecretKeyMessage
          : 'Could not find the requested profile',
      });
    }
    if (!targetProfile) {
      return res.status(404).json({ error: 'Profile not found' });
    }

    // 1. Update Supabase Auth ban status (and confirm email on superadmin approval)
    const authPayload = nextActive
      ? { ban_duration: 'none', ...(action === 'approve' || targetProfile.account_status === 'pending' ? { email_confirm: true } : {}) }
      : { ban_duration: BAN_DURATION };

    const { error: authUpdateError } = await adminClient.auth.admin.updateUserById(
      profileId,
      authPayload
    );
    if (authUpdateError) {
      console.error('Failed to update Supabase Auth user status:', authUpdateError);
      return res.status(isInvalidApiKeyError(authUpdateError) ? 500 : 400).json({
        error: isInvalidApiKeyError(authUpdateError)
          ? invalidSecretKeyMessage
          : authUpdateError.message,
      });
    }

    // 2. Update public.profiles status
    const profilePatch = {
      is_active: nextActive,
      account_status: nextStatus,
      ...(nextActive ? { approved_at: new Date().toISOString(), approved_by: user.id } : {}),
    };

    const { data: updatedProfile, error: updateError } = await adminClient
      .from('profiles')
      .update(profilePatch)
      .eq('id', profileId)
      .select('*')
      .single();

    if (updateError) {
      console.error('Failed to update profile status:', updateError);
      return res.status(500).json({ error: updateError.message || 'Failed to update profile status' });
    }

    return res.status(200).json({ success: true, profile: updatedProfile });
  } catch (error) {
    console.error('Unexpected error updating profile status:', error);
    return res.status(500).json({ error: 'An unexpected error occurred while updating user status' });
  }
}
