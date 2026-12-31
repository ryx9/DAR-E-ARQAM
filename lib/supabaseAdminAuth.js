import { createClient } from '@supabase/supabase-js';

export const isInvalidApiKeyError = error =>
  error?.message?.toLowerCase().includes('invalid api key');

export const invalidSecretKeyMessage =
  'Supabase rejected SUPABASE_SECRET_KEY. Verify that it is an active secret key for the project URL configured on this server.';

/**
 * Verifies the request's Bearer token belongs to an active superadmin.
 * Sends the appropriate HTTP error response and returns null on failure.
 */
export async function requireActiveSuperadmin(req, res) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const secretKey = process.env.SUPABASE_SECRET_KEY;

  if (!supabaseUrl || !publishableKey || !secretKey) {
    console.error('Admin profile API is missing Supabase server configuration');
    res.status(500).json({ error: 'Admin profile actions are not configured on the server' });
    return null;
  }

  const authorization = req.headers.authorization;
  const accessToken = authorization?.startsWith('Bearer ') ? authorization.slice(7) : '';
  if (!accessToken) {
    res.status(401).json({ error: 'Authentication is required' });
    return null;
  }

  const authClient = createClient(supabaseUrl, publishableKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const {
    data: { user },
    error: authError,
  } = await authClient.auth.getUser(accessToken);

  if (authError || !user) {
    res.status(401).json({ error: 'Your session is invalid or expired' });
    return null;
  }

  const adminClient = createClient(supabaseUrl, secretKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: callerProfile, error: callerProfileError } = await adminClient
    .from('profiles')
    .select('id, role, is_active, account_status')
    .eq('id', user.id)
    .maybeSingle();

  if (callerProfileError) {
    console.error('Failed to verify superadmin permissions:', callerProfileError);
    res.status(500).json({
      error: isInvalidApiKeyError(callerProfileError)
        ? invalidSecretKeyMessage
        : 'Could not verify administrator permissions',
    });
    return null;
  }

  if (
    callerProfile?.role?.toLowerCase() !== 'superadmin' ||
    callerProfile.is_active !== true ||
    (callerProfile.account_status && callerProfile.account_status !== 'active')
  ) {
    res.status(403).json({ error: 'Only active superadmins can perform this action' });
    return null;
  }

  return { user, callerProfile, adminClient };
}
