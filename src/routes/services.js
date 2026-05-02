const express = require('express');
const { param } = require('express-validator');
const { getAdminClient } = require('../supabase/clients');
const { handleValidation } = require('../middleware/validate');

const router = express.Router();

router.get('/', async (_req, res) => {
  const admin = getAdminClient();
  const { data, error } = await admin
    .from('services')
    .select('id, slug, name_ar, name_en, description, icon_url, created_at')
    .order('name_ar', { ascending: true });

  if (error) {
    return res.status(500).json({ error: error.message });
  }

  return res.json({ services: data });
});

router.get(
  '/:id',
  [param('id').isUUID()],
  handleValidation,
  async (req, res) => {
    const admin = getAdminClient();
    const { data, error } = await admin
      .from('services')
      .select('id, slug, name_ar, name_en, description, icon_url, created_at')
      .eq('id', req.params.id)
      .single();

    if (error || !data) {
      return res.status(404).json({ error: 'Service not found' });
    }

    return res.json({ service: data });
  }
);

module.exports = router;
