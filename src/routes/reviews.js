const express = require('express');
const { body, param } = require('express-validator');
const { getAdminClient } = require('../supabase/clients');
const { requireAuth, attachProfile, requireRole } = require('../middleware/auth');
const { handleValidation } = require('../middleware/validate');

const router = express.Router();

router.post(
  '/',
  requireAuth,
  attachProfile,
  requireRole('customer'),
  [
    body('booking_id').isUUID(),
    body('rating').isInt({ min: 1, max: 5 }),
    body('comment').optional().trim(),
  ],
  handleValidation,
  async (req, res) => {
    const { booking_id, rating, comment } = req.body;
    const admin = getAdminClient();

    const { data: booking, error: bErr } = await admin
      .from('bookings')
      .select('id, customer_id, provider_id, status')
      .eq('id', booking_id)
      .single();

    if (bErr || !booking) {
      return res.status(404).json({ error: 'Booking not found' });
    }

    if (booking.customer_id !== req.profile.id) {
      return res.status(403).json({ error: 'Only the customer on this booking can review' });
    }

    if (booking.status !== 'completed') {
      return res.status(400).json({ error: 'Booking must be completed before leaving a review' });
    }

    const { data: review, error } = await admin
      .from('reviews')
      .insert({
        booking_id,
        reviewer_id: req.profile.id,
        provider_id: booking.provider_id,
        rating,
        comment: comment || null,
      })
      .select()
      .single();

    if (error) {
      if (error.code === '23505') {
        return res.status(409).json({ error: 'This booking already has a review' });
      }
      return res.status(400).json({ error: error.message });
    }

    return res.status(201).json({ review });
  }
);

router.get(
  '/provider/:providerId',
  [param('providerId').isUUID()],
  handleValidation,
  async (req, res) => {
    const admin = getAdminClient();
    const { data, error } = await admin
      .from('reviews')
      .select(
        `
        id,
        rating,
        comment,
        created_at,
        booking:bookings ( id, service_id, scheduled_at ),
        reviewer:profiles!reviews_reviewer_id_fkey ( id, full_name )
      `
      )
      .eq('provider_id', req.params.providerId)
      .order('created_at', { ascending: false });

    if (error) {
      return res.status(500).json({ error: error.message });
    }

    return res.json({ reviews: data });
  }
);

router.get(
  '/me',
  requireAuth,
  attachProfile,
  requireRole('customer'),
  async (req, res) => {
    const admin = getAdminClient();
    const { data, error } = await admin
      .from('reviews')
      .select(
        `
        id,
        rating,
        comment,
        created_at,
        booking:bookings ( id, service_id, scheduled_at ),
        provider:profiles!reviews_provider_id_fkey ( id, full_name )
      `
      )
      .eq('reviewer_id', req.profile.id)
      .order('created_at', { ascending: false });

    if (error) {
      return res.status(500).json({ error: error.message });
    }

    return res.json({ reviews: data });
  }
);

/** Average rating for a provider */
router.get(
  '/provider/:providerId/summary',
  [param('providerId').isUUID()],
  handleValidation,
  async (req, res) => {
    const admin = getAdminClient();
    const { data, error } = await admin
      .from('reviews')
      .select('rating')
      .eq('provider_id', req.params.providerId);

    if (error) {
      return res.status(500).json({ error: error.message });
    }

    const list = data || [];
    const count = list.length;
    const avg = count === 0 ? null : list.reduce((s, r) => s + r.rating, 0) / count;

    return res.json({
      provider_id: req.params.providerId,
      review_count: count,
      average_rating: avg == null ? null : Math.round(avg * 10) / 10,
    });
  }
);

module.exports = router;
