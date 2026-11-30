// GET /api/health - liveness check
// GET /api/me     - the signed-in user, plus whether to show the Admin link
const express = require('express');
const { requireUser, isAdminEmail } = require('../lib/auth');

const router = express.Router();

router.get('/health', (req, res) => res.json({ ok: true }));

router.get('/me', requireUser, (req, res) => {
  const { id, email } = req.caller;
  res.json({ user: { id, email, is_admin: isAdminEmail(email) } });
});

module.exports = router;
