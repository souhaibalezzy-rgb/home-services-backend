const express = require('express');
const { query } = require('express-validator');
const { getAdminClient } = require('../supabase/clients');
const { requireAuth, attachProfile, requireRole } = require('../middleware/auth');
const { handleValidation } = require('../middleware/validate');

const router = express.Router();

/** List providers; optional filter by service_id */
router.get(
  '/',
  [query('service_id').optional().isUUID()],
  handleValidation,
  async (req, res) => {
    const admin = getAdminClient();
    const serviceId = req.query.service_id;

    if (serviceId) {
      const { data: links, error: linkErr } = await admin
        .from('provider_services')
        .select('provider_id')
        .eq('service_id', serviceId);

      if (linkErr) {
        return res.status(500).json({ error: linkErr.message });
      }

      const ids = [...new Set((links || []).map((r) => r.provider_id))];
      if (ids.length === 0) {
        return res.json({ providers: [] });
      }

      const { data, error } = await admin
        .from('profiles')
        .select('id, full_name, phone, avatar_url, created_at')
        .eq('role', 'provider')
        .in('id', ids);

      if (error) {
        return res.status(500).json({ error: error.message });
      }

      return res.json({ providers: data });
    }

    const { data, error } = await admin
      .from('profiles')
      .select('id, full_name, phone, avatar_url, created_at')
      .eq('role', 'provider')
      .order('full_name', { ascending: true });

    if (error) {
      return res.status(500).json({ error: error.message });
    }

    return res.json({ providers: data });
  }
);

/** Provider sets which services they offer */
router.put(
  '/me/services',
  requireAuth,
  attachProfile,
  requireRole('provider'),
  async (req, res) => {
    const serviceIds = req.body.service_ids;
    if (!Array.isArray(serviceIds) || !serviceIds.every((id) => typeof id === 'string')) {
      return res.status(400).json({ error: 'service_ids must be an array of UUID strings' });
    }

    const admin = getAdminClient();
    const providerId = req.profile.id;

    const { error: delErr } = await admin.from('provider_services').delete().eq('provider_id', providerId);
    if (delErr) {
      return res.status(500).json({ error: delErr.message });
    }

    if (serviceIds.length === 0) {
      return res.json({ message: 'Cleared services', service_ids: [] });
    }

    const rows = serviceIds.map((service_id) => ({ provider_id: providerId, service_id }));
    const { error: insErr } = await admin.from('provider_services').insert(rows);
    if (insErr) {
      return res.status(400).json({ error: insErr.message });
    }

    return res.json({ message: 'Updated', service_ids: serviceIds });
  }
);

router.get('/me/services', requireAuth, attachProfile, requireRole('provider'), async (req, res) => {
  const admin = getAdminClient();
  const { data: links, error } = await admin
    .from('provider_services')
    .select('service_id, services ( id, slug, name_ar, name_en )')
    .eq('provider_id', req.profile.id);

  if (error) {
    return res.status(500).json({ error: error.message });
  }

  return res.json({ services: links });
});

module.exports = router;
