const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { body, validationResult } = require('express-validator');
const config = require('../config');
const { query } = require('../config/db');
const { emailAdmin, emailUser } = require('../utils/mailer');
const { expireOverdueSubscriptions, withSubscription, isPaidPlan, paymentsEnabled } = require('../utils/subscription');
const { ensureOpenPayment, instructionsFor } = require('../utils/payment');
const { syncProfileCustomUrl } = require('../utils/profileUrl');
const {
  categoryLimitError,
  parseCategorySlugs,
  resolveCategoriesBySlugs,
  replaceProfileCategories,
} = require('../utils/profileCategories');

const RESET_GENERIC_MESSAGE = 'If that email is registered, we sent a reset link.';

const PUBLIC_TALENT_MEMBERSHIPS = ['basic', 'premium'];

function signTokens(user) {
  const payload = {
    id: user.id,
    email: user.email,
    role: user.role,
    membership: user.membership,
  };
  const accessToken = jwt.sign(payload, config.jwt.secret, { expiresIn: config.jwt.expiresIn });
  const refreshToken = jwt.sign({ id: user.id }, config.jwt.refreshSecret, {
    expiresIn: config.jwt.refreshExpiresIn,
  });
  return { accessToken, refreshToken };
}

function validate(req) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const err = new Error(errors.array().map((e) => e.msg).join(', '));
    err.status = 400;
    throw err;
  }
}

function isTalentSignup(_value, { req }) {
  return req.body?.role !== 'brand';
}

function isBrandSignup(_value, { req }) {
  return req.body?.role === 'brand';
}

const registerValidators = [
  body('acceptTerms')
    .custom((value) => value === true || value === 'true')
    .withMessage('You must accept the Terms & Conditions to create an account.'),
  body('termsVersion').optional({ values: 'falsy' }).isString().isLength({ max: 40 }),
  body('email').isEmail().withMessage('Valid email required'),
  body('password').isLength({ min: 6 }).withMessage('Password min 6 chars'),
  body('fullName').trim().notEmpty().withMessage('Full name required'),
  body('categorySlug').if(isTalentSignup).optional({ values: 'falsy' }).trim().isString(),
  body('categorySlugs').if(isTalentSignup).optional().isArray({ min: 1 }).withMessage('At least one category required'),
  body('membership').if(isTalentSignup).optional().isIn(PUBLIC_TALENT_MEMBERSHIPS).withMessage('Invalid membership program'),
  body('professionalName').if(isTalentSignup).trim().notEmpty().withMessage('Professional name required'),
  body('country').if(isTalentSignup).trim().notEmpty().withMessage('Country required'),
  body('city').if(isTalentSignup).trim().notEmpty().withMessage('City required'),
  body('bio').if(isTalentSignup).trim().notEmpty().withMessage('Bio is required'),
  body('instagram').if(isTalentSignup).trim().notEmpty().withMessage('Instagram required'),
  body('phone')
    .if(isTalentSignup)
    .trim()
    .notEmpty()
    .withMessage('Phone required')
    .matches(/^[0-9+()]+$/)
    .withMessage('Phone may only contain numbers, +, (, and )'),
  body('whatsapp')
    .if(isTalentSignup)
    .trim()
    .notEmpty()
    .withMessage('WhatsApp required')
    .matches(/^[0-9+()]+$/)
    .withMessage('WhatsApp may only contain numbers, +, (, and )'),
  body('phone')
    .if(isBrandSignup)
    .optional({ values: 'falsy' })
    .matches(/^[0-9+()]+$/)
    .withMessage('Phone may only contain numbers, +, (, and )'),
  body('whatsapp')
    .if(isBrandSignup)
    .optional({ values: 'falsy' })
    .matches(/^[0-9+()]+$/)
    .withMessage('WhatsApp may only contain numbers, +, (, and )'),
  body('website').optional({ values: 'falsy' }).isString(),
  body('gender').if(isTalentSignup).trim().notEmpty().withMessage('Gender required'),
  body('age').optional({ values: 'falsy' }).isInt({ min: 16, max: 100 }).withMessage('Age must be 16–100'),
  body('customFields').optional({ nullable: true }).isObject(),
];

const loginValidators = [
  body('email').isEmail(),
  body('password').notEmpty(),
];

const forgotPasswordValidators = [
  body('email').isEmail().withMessage('Valid email required'),
];

const resetPasswordValidators = [
  body('token').trim().notEmpty().withMessage('Reset token required'),
  body('password').isLength({ min: 6 }).withMessage('Password min 6 chars'),
];

function hashResetToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

async function register(req, res, next) {
  try {
    validate(req);
    const {
      email,
      password,
      fullName,
      professionalName,
      role,
      membership: requestedMembership,
      country,
      city,
      bio,
      instagram,
      phone,
      whatsapp,
      website,
      gender,
      age,
      customFields,
      showNumbersPublic,
      show_numbers_public: showNumbersPublicSnake,
    } = req.body;

    const existing = await query('SELECT id FROM users WHERE email = $1', [email.toLowerCase()]);
    if (existing.rows.length) {
      return res.status(409).json({ error: 'Email already registered' });
    }

    let categoryId = null;
    let categoryIds = [];
    let categorySlugs = [];
    let userRole = role === 'brand' ? 'brand' : 'member';
    let categoryFields = [];

    if (userRole === 'member') {
      const requestedSlugs = parseCategorySlugs(req.body);
      if (!requestedSlugs.length) {
        return res.status(400).json({ error: 'At least one category is required' });
      }
      const limitError = categoryLimitError(requestedSlugs);
      if (limitError) {
        return res.status(400).json({ error: limitError });
      }
      const cats = await resolveCategoriesBySlugs(query, requestedSlugs, { allowBrand: false });
      categoryIds = cats.map((c) => c.id);
      categorySlugs = cats.map((c) => c.slug);
      categoryId = categoryIds[0] || null;

      const fieldsRes = await query(
        `SELECT DISTINCT ON (field_key) field_key, label, field_type, options, is_required
         FROM category_fields
         WHERE category_id = ANY($1::uuid[])
         ORDER BY field_key, sort_order, label`,
        [categoryIds]
      );
      categoryFields = fieldsRes.rows;
    }

    const membership = userRole === 'brand'
      ? 'free'
      // Free mode: every self-signup is on the Starter plan (plan picker is hidden on the site).
      // Only the admin can put someone on Premium.
      : !paymentsEnabled()
        ? 'basic'
        : (PUBLIC_TALENT_MEMBERSHIPS.includes(requestedMembership) ? requestedMembership : 'basic');
    const approvalStatus = userRole === 'brand' ? 'approved' : 'pending';

    if (userRole === 'brand') {
      const brandCat = await query(`SELECT id, slug FROM categories WHERE slug = 'brand-client' LIMIT 1`);
      categoryId = brandCat.rows[0]?.id || null;
      categoryIds = categoryId ? [categoryId] : [];
      categorySlugs = brandCat.rows[0] ? [brandCat.rows[0].slug] : [];
      categoryFields = [];
    }

    const incomingCustom = customFields && typeof customFields === 'object' ? customFields : {};
    const normalizedCustom = {};
    for (const field of categoryFields) {
      const raw = incomingCustom[field.field_key];
      const value = raw == null ? '' : String(raw).trim();
      if (!value) {
        return res.status(400).json({ error: `${field.label} is required` });
      }
      if (!value) continue;
      if (field.field_type === 'dropdown') {
        const opts = Array.isArray(field.options) ? field.options.map(String) : [];
        if (opts.length && !opts.includes(value)) {
          return res.status(400).json({ error: `Invalid value for ${field.label}` });
        }
      }
      if (field.field_type === 'number' && Number.isNaN(Number(value))) {
        return res.status(400).json({ error: `${field.label} must be a number` });
      }
      normalizedCustom[field.field_key] = value;
    }

    const hash = await bcrypt.hash(password, 12);
    const userRes = await query(
      `INSERT INTO users (email, password_hash, role, membership, approval_status, is_active,
                          terms_accepted_at, terms_version)
       VALUES ($1, $2, $3, $4, $5, TRUE, NOW(), $6)
       RETURNING id, email, role, membership, is_verified, approval_status`,
      [email.toLowerCase(), hash, userRole, membership, approvalStatus,
        String(req.body.termsVersion || '').trim().slice(0, 40) || null]
    );
    const user = userRes.rows[0];

    const showNumbersPublicFlag = showNumbersPublic === true || showNumbersPublicSnake === true;

    const profileRes = await query(
      `INSERT INTO profiles (
         user_id, category_id, full_name, professional_name, is_public,
         country, city, bio, instagram, phone, whatsapp, website, gender, age, custom_fields,
         show_numbers_public
       )
       VALUES ($1, $2, $3, $4, FALSE, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::jsonb, $15)
       RETURNING id`,
      [
        user.id,
        categoryId,
        fullName,
        professionalName || fullName,
        country || null,
        city || null,
        bio || null,
        instagram || null,
        phone || null,
        whatsapp || null,
        website || null,
        gender || null,
        age != null && age !== '' ? Number(age) : null,
        JSON.stringify(normalizedCustom),
        userRole === 'member' ? showNumbersPublicFlag : false,
      ]
    );
    await syncProfileCustomUrl(query, profileRes.rows[0].id, fullName);
    if (categoryIds.length) {
      await replaceProfileCategories(query, profileRes.rows[0].id, categoryIds);
    }

    const payloadUser = {
      id: user.id,
      email: user.email,
      role: user.role,
      membership: user.membership,
      approval_status: user.approval_status,
      full_name: fullName,
      professional_name: professionalName || fullName,
    };

    if (userRole === 'brand') {
      const tokens = signTokens(user);
      void emailAdmin(
        'New client signup',
        [
          `${fullName} created a client account.`,
          `Email: ${user.email}`,
          phone ? `Phone: ${phone}` : null,
          whatsapp ? `WhatsApp: ${whatsapp}` : null,
        ].filter(Boolean).join('\n')
      );
      void emailUser(
        user.id,
        'Welcome to BOOK\'D HAUS',
        'Your client account is ready. You can start booking talent right away.',
        '/dashboard'
      );
      return res.status(201).json({
        message: 'Client account created.',
        user: payloadUser,
        ...tokens,
      });
    }

    const paymentsOn = paymentsEnabled();
    const paymentRow = paymentsOn && isPaidPlan(membership) ? await ensureOpenPayment(user) : null;
    const payment = paymentRow ? instructionsFor(user, paymentRow) : null;

    void emailAdmin(
      'New creator application',
      [
        `${fullName || professionalName} applied as a creator.`,
        `Email: ${user.email}`,
        `Membership: ${membership}`,
        categorySlugs.length ? `Categories: ${categorySlugs.join(', ')}` : null,
        country ? `Country: ${country}` : null,
        city ? `City: ${city}` : null,
        phone ? `Phone: ${phone}` : null,
        instagram ? `Instagram: ${instagram}` : null,
        'They still need to log in, fill their portfolio, and add a profile photo before you accept or reject them. A profile photo is mandatory.',
      ].filter(Boolean).join('\n')
    );
    const welcomeName = professionalName || fullName;
    const welcomeAmount = Number(paymentRow?.amount);
    // Free mode welcome email (no payment step). The paid version below is kept for when payments return.
    const freeWelcome = [
      `Welcome to BOOK'D HAUS, ${welcomeName}.`,
      '',
      'Signing up is free — no payment needed.',
      'The first time you log in, follow the steps in order: add a profile photo, then fill your portfolio.',
      'A profile photo is mandatory. Your portfolio and photo stay private until you are accepted.',
      '',
      'Once your portfolio is filled and your profile photo is added, we review your profile. When it is approved, your profile appears on the home page.',
    ];
    void emailUser(
      user.id,
      'Welcome to BOOK\'D HAUS',
      paymentsOn ? [
        `Welcome to BOOK'D HAUS, ${welcomeName}.`,
        '',
        'The first time you log in, follow the steps in order: add a profile photo, fill your portfolio, then pay.',
        'A profile photo is mandatory. Your portfolio and photo stay private until you are accepted.',
        '',
        'Also open Payment in your dashboard and pay.',
        Number.isFinite(welcomeAmount) && welcomeAmount > 0
          ? `The payment is $${welcomeAmount.toFixed(2)} USD.`
          : null,
        'After your portfolio is filled, your profile photo is added, and you pay, we review your profile. When it is approved, your profile appears on the home page.',
        '',
        'If your profile is rejected, you will receive a refund.',
      ].filter((line) => line != null).join('\n') : freeWelcome.join('\n'),
      '/dashboard',
      'Open your dashboard'
    );

    res.status(201).json({
      message: 'Application submitted. Log in, fill your portfolio, and add a profile photo so an admin can accept or reject you. A profile photo is mandatory.',
      user: payloadUser,
      payment,
    });
  } catch (err) {
    next(err);
  }
}

async function login(req, res, next) {
  try {
    validate(req);
    const { email, password } = req.body;
    await expireOverdueSubscriptions();
    const result = await query(
      `SELECT u.id, u.email, u.password_hash, u.role, u.membership, u.is_verified, u.is_active, u.approval_status, u.approval_note,
              u.last_login_at, u.is_complimentary, u.membership_started_at, u.membership_trial_ends_at, u.membership_ends_at,
              p.id AS profile_id, p.full_name, p.professional_name, p.profile_photo_url,
              p.custom_url, c.slug AS category_slug, c.name AS category_name
       FROM users u
       LEFT JOIN profiles p ON p.user_id = u.id
       LEFT JOIN categories c ON c.id = p.category_id
       WHERE u.email = $1`,
      [email.toLowerCase()]
    );
    const user = result.rows[0];
    if (!user || !user.is_active) return res.status(401).json({ error: 'Invalid credentials' });

    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) return res.status(401).json({ error: 'Invalid credentials' });

    if (user.role !== 'admin') {
      if (user.approval_status === 'rejected') {
        const reason = String(user.approval_note || '').trim();
        return res.status(403).json({
          error: reason
            ? `Your application was not approved. Reason: ${reason} — Contact support if you have questions.`
            : 'Your application was not approved. Contact support if you think this is a mistake.',
        });
      }
      if (user.approval_status !== 'approved' && user.approval_status !== 'pending') {
        return res.status(403).json({ error: 'Account is not approved for login.' });
      }
    }

    const firstLogin = !user.last_login_at;
    await query('UPDATE users SET last_login_at = NOW() WHERE id = $1', [user.id]);
    delete user.password_hash;
    delete user.is_active;
    delete user.last_login_at;
    delete user.approval_note;
    const payloadUser = withSubscription(user);
    const tokens = signTokens(payloadUser);
    res.json({ user: payloadUser, first_login: firstLogin, ...tokens });
  } catch (err) {
    next(err);
  }
}

async function me(req, res, next) {
  try {
    await expireOverdueSubscriptions();
    const result = await query(
      `SELECT u.id, u.email, u.role, u.membership, u.is_verified, u.approval_status, u.created_at,
              u.is_complimentary, u.membership_started_at, u.membership_trial_ends_at, u.membership_ends_at,
              p.id AS profile_id, p.full_name, p.professional_name, p.profile_photo_url,
              p.custom_url, c.slug AS category_slug, c.name AS category_name
       FROM users u
       LEFT JOIN profiles p ON p.user_id = u.id
       LEFT JOIN categories c ON c.id = p.category_id
       WHERE u.id = $1`,
      [req.user.id]
    );
    if (!result.rows[0]) return res.status(404).json({ error: 'User not found' });
    res.json(withSubscription(result.rows[0]));
  } catch (err) {
    next(err);
  }
}

async function forgotPassword(req, res, next) {
  try {
    validate(req);
    const email = String(req.body.email || '').toLowerCase().trim();

    const result = await query(
      `SELECT id FROM users WHERE email = $1 AND is_active = TRUE`,
      [email]
    );
    const user = result.rows[0];
    if (!user) {
      return res.json({ message: RESET_GENERIC_MESSAGE });
    }

    await query(
      `UPDATE password_reset_tokens SET used_at = NOW()
       WHERE user_id = $1 AND used_at IS NULL`,
      [user.id]
    );

    const token = crypto.randomBytes(32).toString('hex');
    await query(
      `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
       VALUES ($1, $2, NOW() + INTERVAL '1 hour')`,
      [user.id, hashResetToken(token)]
    );

    void emailUser(
      user.id,
      'Reset your BOOK\'D HAUS password',
      'We received a request to reset your password. This link expires in 1 hour. If you did not ask for this, you can ignore the email.',
      `/auth/reset-password?token=${encodeURIComponent(token)}`,
      'Reset password'
    );

    res.json({ message: RESET_GENERIC_MESSAGE });
  } catch (err) {
    next(err);
  }
}

async function resetPassword(req, res, next) {
  try {
    validate(req);
    const token = String(req.body.token || '').trim();
    const password = req.body.password;

    const result = await query(
      `SELECT t.id, t.user_id
       FROM password_reset_tokens t
       JOIN users u ON u.id = t.user_id
       WHERE t.token_hash = $1
         AND t.used_at IS NULL
         AND t.expires_at > NOW()
         AND u.is_active = TRUE`,
      [hashResetToken(token)]
    );
    const row = result.rows[0];
    if (!row) {
      return res.status(400).json({ error: 'This reset link is invalid or has expired.' });
    }

    const hash = await bcrypt.hash(password, 12);
    await query(
      `UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2`,
      [hash, row.user_id]
    );
    await query(
      `UPDATE password_reset_tokens SET used_at = NOW()
       WHERE user_id = $1 AND used_at IS NULL`,
      [row.user_id]
    );

    res.json({ message: 'Your password has been updated. You can log in now.' });
  } catch (err) {
    next(err);
  }
}

async function refresh(req, res, next) {
  try {
    const { refreshToken } = req.body;
    if (!refreshToken) return res.status(400).json({ error: 'refreshToken required' });
    const decoded = jwt.verify(refreshToken, config.jwt.refreshSecret);
    await expireOverdueSubscriptions();
    const result = await query(
      `SELECT id, email, role, membership, is_verified, is_active, approval_status,
              is_complimentary, membership_started_at, membership_trial_ends_at, membership_ends_at
       FROM users WHERE id = $1`,
      [decoded.id]
    );
    const user = result.rows[0];
    if (!user || !user.is_active) return res.status(401).json({ error: 'Invalid refresh token' });
    if (
      user.role !== 'admin' &&
      user.approval_status !== 'approved' &&
      user.approval_status !== 'pending'
    ) {
      return res.status(401).json({ error: 'Invalid refresh token' });
    }
    delete user.is_active;
    delete user.approval_status;
    res.json(signTokens(withSubscription(user)));
  } catch {
    res.status(401).json({ error: 'Invalid refresh token' });
  }
}

module.exports = {
  register,
  login,
  forgotPassword,
  resetPassword,
  me,
  refresh,
  registerValidators,
  loginValidators,
  forgotPasswordValidators,
  resetPasswordValidators,
};
