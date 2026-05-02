const express = require('express');
const { body, param, query } = require('express-validator');
const { getAdminClient } = require('../supabase/clients');
const { requireAuth, attachProfile, requireRole } = require('../middleware/auth');
const { handleValidation } = require('../middleware/validate');

const router = express.Router();

const allowedTransitions = {
  customer: {
    pending: ['cancelled'],
    confirmed: ['cancelled'],
  },
  provider: {
    pending: ['confirmed', 'cancelled'],
    confirmed: ['in_progress', 'cancelled'],
    in_progress: ['completed', 'cancelled'],
  },
};

router.post(
  '/',
  requireAuth,
  attachProfile,
  requireRole('customer'),
  [
    body('provider_id').isUUID(),
    body('service_id').isUUID(),
    body('scheduled_at').isISO8601(),
    body('address').trim().notEmpty(),
    body('notes').optional().trim(),
  ],
  handleValidation,
  async (req, res) => {
    const { provider_id, service_id, scheduled_at, address, notes } = req.body;
    const admin = getAdminClient();

    const { data: provider, error: pErr } = await admin
      .from('profiles')
      .select('id, role')
      .eq('id', provider_id)
      .single();

    if (pErr || !provider || provider.role !== 'provider') {
      return res.status(400).json({ error: 'Invalid provider' });
    }

    if (provider_id === req.profile.id) {
      return res.status(400).json({ error: 'Cannot book yourself' });
    }

    const { data: booking, error } = await admin
      .from('bookings')
      .insert({
        customer_id: req.profile.id,
        provider_id,
        service_id,
        scheduled_at,
        address,
        notes: notes || null,
        status: 'pending',
      })
      .select()
      .single();

    if (error) {
      return res.status(400).json({ error: error.message });
    }

    return res.status(201).json({ booking });
  }
);

router.get(
  '/',
  requireAuth,
  attachProfile,
  [query('status').optional().trim()],
  handleValidation,
  async (req, res) => {
    const admin = getAdminClient();
    const status = req.query.status;
    let q = admin.from('bookings').select(`
        *,
        service:services ( id, slug, name_ar, name_en ),
        customer:profiles!bookings_customer_id_fkey ( id, full_name, phone ),
        provider:profiles!bookings_provider_id_fkey ( id, full_name, phone )
      `);

    if (req.profile.role === 'customer') {
      q = q.eq('customer_id', req.profile.id);
    } else {
      q = q.eq('provider_id', req.profile.id);
    }

    if (status) {
      q = q.eq('status', status);
    }

    const { data, error } = await q.order('scheduled_at', { ascending: true });

    if (error) {
      return res.status(500).json({ error: error.message });
    }

    return res.json({ bookings: data });
  }
);

router.get(
  '/:id',
  requireAuth,
  attachProfile,
  [param('id').isUUID()],
  handleValidation,
  async (req, res) => {
    const admin = getAdminClient();
    const { data, error } = await admin
      .from('bookings')
      .select(
        `
        *,
        service:services ( id, slug, name_ar, name_en ),
        customer:profiles!bookings_customer_id_fkey ( id, full_name, phone ),
        provider:profiles!bookings_provider_id_fkey ( id, full_name, phone )
      `
      )
      .eq('id', req.params.id)
      .single();

    if (error || !data) {
      return res.status(404).json({ error: 'Booking not found' });
    }

    const isCustomer = data.customer_id === req.profile.id;
    const isProvider = data.provider_id === req.profile.id;
    if (!isCustomer && !isProvider) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    return res.json({ booking: data });
  }
);

router.patch(
  '/:id/status',
  requireAuth,
  attachProfile,
  [
    param('id').isUUID(),
    body('status').isIn(['pending', 'confirmed', 'in_progress', 'completed', 'cancelled']),
  ],
  handleValidation,
  async (req, res) => {
    const newStatus = req.body.status;
    const admin = getAdminClient();

    const { data: booking, error: fetchErr } = await admin
      .from('bookings')
      .select('id, status, customer_id, provider_id')
      .eq('id', req.params.id)
      .single();

    if (fetchErr || !booking) {
      return res.status(404).json({ error: 'Booking not found' });
    }

    const role = req.profile.role;
    const isCustomer = booking.customer_id === req.profile.id;
    const isProvider = booking.provider_id === req.profile.id;

    if (role === 'customer' && !isCustomer) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    if (role === 'provider' && !isProvider) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const map = role === 'customer' ? allowedTransitions.customer : allowedTransitions.provider;
    const allowed = map[booking.status] || [];
    if (!allowed.includes(newStatus)) {
      return res.status(400).json({
        error: `Cannot move from ${booking.status} to ${newStatus} as ${role}`,
      });
    }

    const { data: updated, error } = await admin
      .from('bookings')
      .update({ status: newStatus, updated_at: new Date().toISOString() })
      .eq('id', req.params.id)
      .select()
      .single();

    if (error) {
      return res.status(400).json({ error: error.message });
    }

    return res.json({ booking: updated });
  }
);

module.exports = router;
