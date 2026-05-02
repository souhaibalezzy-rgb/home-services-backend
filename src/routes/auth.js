const express = require('express');
const { body } = require('express-validator');
const { getAdminClient, getAnonClient } = require('../supabase/clients');
const { requireAuth, attachProfile } = require('../middleware/auth');
const { handleValidation } = require('../middleware/validate');

const router = express.Router();

router.post(
  '/register',
  [
    body('email').isEmail().normalizeEmail(),
    body('password').isLength({ min: 6 }),
    body('full_name').trim().notEmpty(),
    body('phone').optional().trim(),
    body('role').isIn(['customer', 'provider']),
  ],
  handleValidation,
  async (req, res) => {
    const { email, password, full_name, phone, role } = req.body;
    const admin = getAdminClient();

    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name, phone: phone || null, role },
    });

    if (createErr) {
      return res.status(400).json({ error: createErr.message });
    }

    const { error: profileErr } = await admin.from('profiles').upsert(
      {
        id: created.user.id,
        role,
        full_name,
        phone: phone || null,
      },
      { onConflict: 'id' }
    );

    if (profileErr) {
      return res.status(500).json({ error: profileErr.message });
    }

    return res.status(201).json({
      message: 'User created. You can sign in.',
      user: { id: created.user.id, email: created.user.email },
    });
  }
);

router.post(
  '/login',
  [
    body('email').isEmail().normalizeEmail(),
    body('password').notEmpty(),
  ],
  handleValidation,
  async (req, res) => {
    const { email, password } = req.body;
    const anon = getAnonClient();

    const { data, error } = await anon.auth.signInWithPassword({ email, password });

    if (error) {
      return res.status(401).json({ error: error.message });
    }

    const admin = getAdminClient();
    const { data: profile } = await admin
      .from('profiles')
      .select('id, role, full_name, phone, avatar_url, created_at')
      .eq('id', data.user.id)
      .single();

    return res.json({
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
      expires_at: data.session.expires_at,
      user: {
        id: data.user.id,
        email: data.user.email,
        profile: profile || null,
      },
    });
  }
);

router.get('/me', requireAuth, attachProfile, async (req, res) => {
  const admin = getAdminClient();
  const { data: profile, error } = await admin
    .from('profiles')
    .select('id, role, full_name, phone, avatar_url, created_at')
    .eq('id', req.user.id)
    .single();

  if (error) {
    return res.status(404).json({ error: 'Profile not found' });
  }

  return res.json({
    user: { id: req.user.id, email: req.user.email },
    profile,
  });
});

router.patch(
  '/profile',
  requireAuth,
  attachProfile,
  [
    body('full_name').optional().trim().notEmpty(),
    body('phone').optional().trim(),
    body('avatar_url').optional({ checkFalsy: true }).trim().isURL(),
  ],
  handleValidation,
  async (req, res) => {
    const updates = {};
    if (req.body.full_name != null) updates.full_name = req.body.full_name;
    if (req.body.phone !== undefined) updates.phone = req.body.phone || null;
    if (req.body.avatar_url !== undefined) updates.avatar_url = req.body.avatar_url || null;
    updates.updated_at = new Date().toISOString();

    if (Object.keys(updates).length <= 1) {
      return res.status(400).json({ error: 'No valid fields to update' });
    }

    const admin = getAdminClient();
    const { data, error } = await admin
      .from('profiles')
      .update(updates)
      .eq('id', req.user.id)
      .select()
      .single();

    if (error) {
      return res.status(400).json({ error: error.message });
    }

    return res.json({ profile: data });
  }
);

module.exports = router;
