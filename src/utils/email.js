import { auth } from '../firebase';
import { getCanonicalOrigin } from '../domain/runtimeConfig.ts';

/**
 * Triggers a server-rendered security email template.
 * Never sends raw HTML from the client and never writes directly to security_alerts.
 */
export const sendSecurityEmail = async (templateId, data = {}) => {
  const user = auth.currentUser;
  if (!user) return { ok: false, reason: 'unauthenticated' };
  const allowed = new Set(['signin', 'signout', 'welcome', 'delete']);
  if (!allowed.has(templateId)) return { ok: false, reason: 'invalid_template' };

  try {
    const idToken = await user.getIdToken();
    const baseUrl = getCanonicalOrigin();
    const resp = await fetch(`${baseUrl}/api/send-email`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        templateId,
        name: data.name || user.displayName || '',
      }),
    });
    if (!resp.ok) {
      return { ok: false, status: resp.status };
    }
    return { ok: true };
  } catch {
    return { ok: false, reason: 'network_error' };
  }
};
