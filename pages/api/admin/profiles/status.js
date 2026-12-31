import {
  invalidSecretKeyMessage,
  isInvalidApiKeyError,
  requireActiveSuperadmin,
} from '../../../../lib/supabaseAdminAuth';

const BAN_DURATION = '876000h';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const rawIds = Array.isArray(req.body?.ids) ? req.body.ids : [];
  const ids = [...new Set(rawIds.filter(id => typeof id === 'string' && id.trim()))];
  const action = req.body?.action;
  const hasExplicitBool = typeof req.body?.is_active === 'boolean';

  if (ids.length === 0) {
    return res.status(400).json({ error: 'Select at least one profile' });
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

    if (!nextActive && ids.includes(user.id)) {
      return res.status(400).json({ error: 'You cannot block your own superadmin account' });
    }

    const { data: targets, error: fetchError } = await adminClient
      .from('profiles')
      .select('id, account_status')
      .in('id', ids);

    if (fetchError) {
      return res.status(500).json({
        error: isInvalidApiKeyError(fetchError)
          ? invalidSecretKeyMessage
          : 'Could not load target profiles',
      });
    }

    const targetMap = new Map((targets || []).map(p => [p.id, p]));
    const updatedIds = [];
    const failed = [];

    for (const id of ids) {
      const target = targetMap.get(id);
      if (!target) {
        failed.push({ id, error: 'Profile not found' });
        continue;
      }

      const authPayload = nextActive
        ? {
            ban_duration: 'none',
            ...(action === 'approve' || target.account_status === 'pending'
              ? { email_confirm: true }
              : {}),
          }
        : { ban_duration: BAN_DURATION };

      const { error: authErr } = await adminClient.auth.admin.updateUserById(id, authPayload);
      if (authErr) {
        failed.push({ id, error: authErr.message });
        continue;
      }

      const patch = {
        is_active: nextActive,
        account_status: nextStatus,
        ...(nextActive ? { approved_at: new Date().toISOString(), approved_by: user.id } : {}),
      };
      const { error: dbErr } = await adminClient.from('profiles').update(patch).eq('id', id);
      if (dbErr) {
        failed.push({ id, error: dbErr.message });
        continue;
      }
      updatedIds.push(id);
    }

    if (updatedIds.length === 0 && failed.length > 0) {
      return res.status(400).json({ error: failed[0].error || 'Bulk status update failed', failed });
    }

    return res.status(200).json({
      success: true,
      updatedIds,
      failed,
      is_active: nextActive,
      account_status: nextStatus,
    });
  } catch (error) {
    console.error('Unexpected error in bulk profile status update:', error);
    return res.status(500).json({ error: 'An unexpected error occurred during bulk update' });
  }
}
