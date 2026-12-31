import {
  invalidSecretKeyMessage,
  isInvalidApiKeyError,
  requireActiveSuperadmin,
} from '../../../../../lib/supabaseAdminAuth';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const profileId = req.query.id;
  const password = req.body?.password;
  if (
    typeof profileId !== 'string' ||
    !profileId ||
    typeof password !== 'string' ||
    password.length < 8
  ) {
    return res
      .status(400)
      .json({ error: 'A profile ID and password of at least 8 characters are required' });
  }

  try {
    const auth = await requireActiveSuperadmin(req, res);
    if (!auth) return;
    const { adminClient } = auth;

    const { data: targetProfile, error: targetProfileError } = await adminClient
      .from('profiles')
      .select('id')
      .eq('id', profileId)
      .maybeSingle();

    if (targetProfileError) {
      console.error('Failed to find profile for password update:', targetProfileError);
      return res.status(500).json({
        error: isInvalidApiKeyError(targetProfileError)
          ? invalidSecretKeyMessage
          : 'Could not find the requested profile',
      });
    }
    if (!targetProfile) {
      return res.status(404).json({ error: 'Profile not found' });
    }

    const { error: updateError } = await adminClient.auth.admin.updateUserById(profileId, {
      password,
    });
    if (updateError) {
      return res.status(isInvalidApiKeyError(updateError) ? 500 : 400).json({
        error: isInvalidApiKeyError(updateError) ? invalidSecretKeyMessage : updateError.message,
      });
    }

    return res.status(200).json({ success: true });
  } catch (error) {
    console.error('Unexpected error changing profile password:', error);
    return res
      .status(500)
      .json({ error: 'An unexpected error occurred while changing the password' });
  }
}
