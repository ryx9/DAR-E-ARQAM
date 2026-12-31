import {
  invalidSecretKeyMessage,
  isInvalidApiKeyError,
  requireActiveSuperadmin,
} from '../../../../../lib/supabaseAdminAuth';

export default async function handler(req, res) {
  if (req.method !== 'DELETE') {
    res.setHeader('Allow', 'DELETE');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const profileId = req.query.id;
  if (typeof profileId !== 'string' || !profileId) {
    return res.status(400).json({ error: 'A valid profile ID is required' });
  }

  try {
    const auth = await requireActiveSuperadmin(req, res);
    if (!auth) return;
    const { user, adminClient } = auth;

    if (profileId === user.id) {
      return res.status(400).json({ error: 'You cannot delete your own superadmin account' });
    }

    const { data: targetProfile, error: targetError } = await adminClient
      .from('profiles')
      .select('id')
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

    // Delete public.profiles first so FK references fail cleanly before touching auth.users.
    const { error: profileDeleteError } = await adminClient
      .from('profiles')
      .delete()
      .eq('id', profileId);

    if (profileDeleteError) {
      if (profileDeleteError.code === '23503') {
        return res.status(409).json({
          error:
            'This account has linked school records and cannot be deleted. Block the user instead.',
        });
      }
      return res.status(400).json({ error: profileDeleteError.message });
    }

    // Now remove the Supabase Auth account so no orphan auth.users row remains.
    const { error: authDeleteError } = await adminClient.auth.admin.deleteUser(profileId);
    if (authDeleteError && authDeleteError.status !== 404) {
      console.error('Deleted profile row but failed to delete auth user:', authDeleteError);
      return res.status(200).json({
        success: true,
        warning: 'Profile removed, but Auth cleanup returned: ' + authDeleteError.message,
      });
    }

    return res.status(200).json({ success: true });
  } catch (error) {
    console.error('Unexpected error deleting profile:', error);
    return res.status(500).json({ error: 'An unexpected error occurred while deleting the profile' });
  }
}
