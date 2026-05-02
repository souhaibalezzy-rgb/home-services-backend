const { createUserClient, getAdminClient } = require('../supabase/clients');

async function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;

  if (!token) {
    return res.status(401).json({ error: 'Missing Authorization Bearer token' });
  }

  try {
    const supabase = createUserClient(token);
    const { data: { user }, error } = await supabase.auth.getUser();

    if (error || !user) {
      return res.status(401).json({ error: 'Invalid or expired token' });
    }

    req.user = user;
    req.accessToken = token;
    next();
  } catch (e) {
    return res.status(401).json({ error: 'Authentication failed' });
  }
}

async function attachProfile(req, res, next) {
  if (!req.user) {
    return res.status(500).json({ error: 'attachProfile must run after requireAuth' });
  }

  const admin = getAdminClient();
  const { data: profile, error } = await admin
    .from('profiles')
    .select('id, role, full_name, phone')
    .eq('id', req.user.id)
    .single();

  if (error || !profile) {
    return res.status(403).json({ error: 'Profile not found. Complete registration.' });
  }

  req.profile = profile;
  next();
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.profile) {
      return res.status(500).json({ error: 'Profile not loaded; use attachProfile before requireRole' });
    }
    if (!roles.includes(req.profile.role)) {
      return res.status(403).json({ error: 'Insufficient role for this action' });
    }
    next();
  };
}

module.exports = { requireAuth, attachProfile, requireRole };
