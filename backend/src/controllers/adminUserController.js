const bcrypt = require('bcryptjs');
const { query, getClient } = require('../config/db');
const { parsePageLimit } = require('../utils/pagination');
const { emailUser } = require('../utils/mailer');
const { notify } = require('../utils/notify');
const {
  isPaidPlan,
  isComplimentary,
  isComplimentaryRecord,
  paymentsEnabled,
  withSubscription,
  startPaidPeriod,
  clearPaidPeriod,
  expireOverdueSubscriptions,
  endSubscription,
  remindSubscription,
} = require('../utils/subscription');
const { hasConfirmedPayment, markPaymentsApplied, closeOpenPayments } = require('../utils/payment');
const { syncProfileCustomUrl, profilePublicPath } = require('../utils/profileUrl');
const config = require('../config');
const { applicationReadiness, MIN_APPLICATION_IMAGES } = require('../utils/portfolioLimit');
const {
  parseCategorySlugs,
  resolveCategoriesBySlugs,
  replaceProfileCategories,
  getCategoriesForProfiles,
  attachCategories,
} = require('../utils/profileCategories');

const APPROVAL_STATUSES = ['pending', 'approved', 'rejected'];

/**
 * Approved paid members whose plan ran out, so the expiry job hid their profile
 * (they were public before and did not renew). Uses aliases u = users, p = profiles.
 */
const HIDDEN_FOR_PAYMENT_SQL = `(
  u.role = 'member'
  AND u.approval_status = 'approved'
  AND u.is_active = TRUE
  AND u.membership IN ('basic', 'premium')
  AND COALESCE(u.is_complimentary, FALSE) = FALSE
  AND u.membership_ends_at IS NOT NULL
  AND u.membership_ends_at <= NOW()
  AND p.id IS NOT NULL
  AND COALESCE(p.is_public, FALSE) = FALSE
)`;

const USER_SELECT = `
  u.id, u.email, u.role, u.membership, u.is_complimentary, u.is_verified, u.is_active,
  u.approval_status, u.approval_note, u.reviewed_at, u.created_at, u.last_login_at,
  u.membership_started_at, u.membership_trial_ends_at, u.membership_ends_at,
  EXISTS (
    SELECT 1 FROM subscription_payments spc
    WHERE spc.user_id = u.id AND spc.status = 'confirmed'
  ) AS payment_confirmed,
  (
    SELECT sp.status FROM subscription_payments sp
    WHERE sp.user_id = u.id
    ORDER BY CASE sp.status
      WHEN 'confirmed' THEN 0 WHEN 'pending' THEN 1 WHEN 'awaiting' THEN 2 ELSE 3
    END, sp.created_at DESC
    LIMIT 1
  ) AS payment_status,
  (
    SELECT sp.reference FROM subscription_payments sp
    WHERE sp.user_id = u.id
    ORDER BY CASE sp.status
      WHEN 'confirmed' THEN 0 WHEN 'pending' THEN 1 WHEN 'awaiting' THEN 2 ELSE 3
    END, sp.created_at DESC
    LIMIT 1
  ) AS payment_reference,
  p.id AS profile_id, p.full_name, p.professional_name, p.country, p.city,
  p.bio, p.instagram, p.phone, p.whatsapp, p.website, p.gender, p.age,
  p.profile_photo_url, p.is_public, p.custom_fields, p.availability,
  ${HIDDEN_FOR_PAYMENT_SQL} AS hidden_for_payment,
  c.slug AS category_slug, c.name AS category_name,
  (
    SELECT COUNT(*)::int FROM portfolio_items pi
    WHERE pi.profile_id = p.id
  ) AS portfolio_count,
  (
    SELECT COUNT(*)::int FROM portfolio_items pi
    WHERE pi.profile_id = p.id
      AND pi.media_type <> 'video' AND pi.media_type <> 'pdf'
      AND COALESCE(pi.url, '') !~* '\\.pdf([?#]|$)'
  ) AS portfolio_image_count,
  (
    SELECT COUNT(*)::int FROM portfolio_items pi
    WHERE pi.profile_id = p.id
      AND (pi.media_type = 'pdf' OR COALESCE(pi.url, '') ~* '\\.pdf([?#]|$)')
  ) AS portfolio_pdf_count
`;

async function fetchAdminUser(userId) {
  const result = await query(
    `SELECT ${USER_SELECT}
     FROM users u
     LEFT JOIN profiles p ON p.user_id = u.id
     LEFT JOIN categories c ON c.id = p.category_id
     WHERE u.id = $1`,
    [userId]
  );
  const user = result.rows[0] || null;
  if (user?.profile_id) {
    const categoriesByProfile = await getCategoriesForProfiles(query, [user.profile_id]);
    attachCategories(user, categoriesByProfile.get(String(user.profile_id)) || []);
  }
  return user;
}

async function attachCategoriesToUsers(users) {
  const profileIds = users.map((u) => u.profile_id).filter(Boolean);
  const categoriesByProfile = await getCategoriesForProfiles(query, profileIds);
  return users.map((user) => {
    if (user.profile_id) {
      attachCategories(user, categoriesByProfile.get(String(user.profile_id)) || []);
    }
    return user;
  });
}

async function listUsers(req, res, next) {
  try {
    await expireOverdueSubscriptions();
    const { page, limit, offset } = parsePageLimit(req.query);
    const {
      q,
      role,
      membership,
      verified,
      approval_status: approvalStatus,
      payment_confirmed: paymentConfirmed,
    } = req.query;
    const params = [];
    const where = ['1=1'];

    if (q) {
      params.push(`%${q}%`);
      where.push(`(u.email ILIKE $${params.length} OR p.full_name ILIKE $${params.length} OR p.professional_name ILIKE $${params.length})`);
    }
    if (role) {
      params.push(role);
      where.push(`u.role = $${params.length}`);
    } else {
      where.push(`u.role = 'member'`);
    }
    if (membership) {
      params.push(membership);
      where.push(`u.membership = $${params.length}`);
    }
    if (verified === 'true') where.push('u.is_verified = TRUE');
    if (verified === 'false') where.push('u.is_verified = FALSE');

    const paidConfirmedSql = `EXISTS (
      SELECT 1 FROM subscription_payments spc
      WHERE spc.user_id = u.id AND spc.status = 'confirmed'
    )`;

    // Paid but not yet approved/rejected — review queue for admins.
    if (approvalStatus === 'payment_hidden') {
      // Was public, plan ran out, profile hidden — can be shown again while signup is free.
      where.push(HIDDEN_FOR_PAYMENT_SQL);
    } else if (approvalStatus === 'paid_pending') {
      where.push(`u.approval_status = 'pending'`);
      where.push(paidConfirmedSql);
      where.push(`COALESCE(u.is_complimentary, FALSE) = FALSE`);
    } else if (approvalStatus && APPROVAL_STATUSES.includes(approvalStatus)) {
      params.push(approvalStatus);
      where.push(`u.approval_status = $${params.length}`);
    }

    if (paymentConfirmed === 'true') {
      where.push(paidConfirmedSql);
    } else if (paymentConfirmed === 'false') {
      where.push(`NOT (${paidConfirmedSql})`);
    }

    const countRes = await query(
      `SELECT COUNT(*)::int AS total FROM users u
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE ${where.join(' AND ')}`,
      params
    );

    params.push(limit, offset);
    const result = await query(
      `SELECT ${USER_SELECT}
       FROM users u
       LEFT JOIN profiles p ON p.user_id = u.id
       LEFT JOIN categories c ON c.id = p.category_id
       WHERE ${where.join(' AND ')}
       ORDER BY u.created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    const withCats = await attachCategoriesToUsers(result.rows);
    res.json({
      data: withCats.map(withSubscription),
      pagination: {
        page,
        limit,
        total: countRes.rows[0].total,
        totalPages: Math.ceil(countRes.rows[0].total / limit),
      },
    });
  } catch (err) {
    next(err);
  }
}

async function getUser(req, res, next) {
  try {
    const user = await fetchAdminUser(req.params.id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(withSubscription(user));
  } catch (err) {
    next(err);
  }
}

async function updateUser(req, res, next) {
  try {
    const { id } = req.params;
    const {
      role,
      membership,
      is_verified: isVerified,
      is_active: isActive,
      approval_status: approvalStatus,
      approval_note: approvalNote,
      email,
      full_name: fullName,
      professional_name: professionalName,
      country,
      city,
      bio,
      instagram,
      phone,
      whatsapp,
      website,
      gender,
      age,
      categorySlug,
      custom_fields: customFields,
      availability,
    } = req.body;

    const existing = await query(
      'SELECT id, role, email, approval_status, membership, is_complimentary FROM users WHERE id = $1',
      [id]
    );
    if (!existing.rows[0]) return res.status(404).json({ error: 'User not found' });

    if (
      approvalStatus === 'approved'
      && existing.rows[0].approval_status !== 'approved'
      && existing.rows[0].role === 'member'
    ) {
      const nextPlan = membership !== undefined ? membership : existing.rows[0].membership;
      if (isPaidPlan(nextPlan) && !isComplimentary(existing.rows[0]) && !(await hasConfirmedPayment(id))) {
        return res.status(400).json({
          error: 'Confirm this member\'s card payment before approving their profile.',
        });
      }
    }

    // Creators can't be approved until their application is complete:
    // a profile photo plus at least 5 portfolio images or 1 PDF.
    if (
      approvalStatus === 'approved'
      && existing.rows[0].approval_status !== 'approved'
      && existing.rows[0].role === 'member'
    ) {
      const readiness = await applicationReadiness(id);
      if (!readiness.ready) {
        const missing = [];
        if (!readiness.hasPhoto) missing.push('a profile photo');
        if (!readiness.portfolioMet) {
          missing.push(`at least ${MIN_APPLICATION_IMAGES} portfolio images or 1 PDF (has ${readiness.images} image${readiness.images === 1 ? '' : 's'}, ${readiness.pdfs} PDF${readiness.pdfs === 1 ? '' : 's'})`);
        }
        return res.status(400).json({
          error: `This application is incomplete — it still needs ${missing.join(' and ')}.`,
        });
      }
    }

    const userUpdates = [];
    const userParams = [];

    if (role !== undefined) {
      userParams.push(role);
      userUpdates.push(`role = $${userParams.length}`);
    }
    if (membership !== undefined) {
      userParams.push(membership);
      userUpdates.push(`membership = $${userParams.length}`);
    }
    if (isVerified !== undefined) {
      userParams.push(!!isVerified);
      userUpdates.push(`is_verified = $${userParams.length}`);
    }
    if (isActive !== undefined) {
      userParams.push(!!isActive);
      userUpdates.push(`is_active = $${userParams.length}`);
    }
    if (email !== undefined) {
      const nextEmail = String(email || '').trim().toLowerCase();
      if (!nextEmail || !nextEmail.includes('@') || !nextEmail.includes('.') || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) {
        return res.status(400).json({ error: 'Valid email is required (must include @ and .)' });
      }
      userParams.push(nextEmail);
      userUpdates.push(`email = $${userParams.length}`);
    }
    if (approvalStatus !== undefined) {
      if (!APPROVAL_STATUSES.includes(approvalStatus)) {
        return res.status(400).json({ error: 'Invalid approval_status' });
      }
      userParams.push(approvalStatus);
      userUpdates.push(`approval_status = $${userParams.length}`);
      userUpdates.push('reviewed_at = NOW()');
      if (approvalNote !== undefined) {
        userParams.push(approvalNote || null);
        userUpdates.push(`approval_note = $${userParams.length}`);
      }
    } else if (approvalNote !== undefined) {
      userParams.push(approvalNote || null);
      userUpdates.push(`approval_note = $${userParams.length}`);
    }

    const profileTouched =
      fullName !== undefined ||
      professionalName !== undefined ||
      country !== undefined ||
      city !== undefined ||
      bio !== undefined ||
      instagram !== undefined ||
      phone !== undefined ||
      whatsapp !== undefined ||
      website !== undefined ||
      gender !== undefined ||
      age !== undefined ||
      categorySlug !== undefined ||
      customFields !== undefined ||
      availability !== undefined ||
      approvalStatus !== undefined;

    if (!userUpdates.length && !profileTouched) {
      return res.status(400).json({ error: 'No fields to update' });
    }

    if (userUpdates.length) {
      userParams.push(id);
      try {
        await query(
          `UPDATE users SET ${userUpdates.join(', ')}, updated_at = NOW()
           WHERE id = $${userParams.length}`,
          userParams
        );
      } catch (err) {
        if (err.code === '23505') return res.status(409).json({ error: 'Email already in use' });
        throw err;
      }
    }

    const nextMembership = membership !== undefined ? membership : existing.rows[0].membership;
    const becameApproved = approvalStatus === 'approved' && existing.rows[0].approval_status !== 'approved';
    const paidPlanChanged = membership !== undefined && membership !== existing.rows[0].membership;
    const willBeApproved =
      approvalStatus === 'approved'
      || (approvalStatus === undefined && existing.rows[0].approval_status === 'approved');
    const nextComplimentary = isComplimentary({
      ...existing.rows[0],
      membership: nextMembership,
    });

    if (
      existing.rows[0].role === 'member'
      && !nextComplimentary
      && isPaidPlan(nextMembership)
      && (becameApproved || (paidPlanChanged && willBeApproved))
    ) {
      await startPaidPeriod(id);
      if (becameApproved) {
        await markPaymentsApplied(id);
      }
      if (willBeApproved) {
        await query(`UPDATE profiles SET is_public = TRUE, updated_at = NOW() WHERE user_id = $1`, [id]);
      }
    } else if (existing.rows[0].role === 'member' && nextComplimentary) {
      // Free mode makes every member complimentary, but keep paid dates/invoices on file
      // so they are still there when payments are switched back on.
      const reallyComplimentary = paymentsEnabled()
        || isComplimentaryRecord({ ...existing.rows[0], membership: nextMembership });
      if (reallyComplimentary) {
        await clearPaidPeriod(id);
        await closeOpenPayments(id);
      }
      if (willBeApproved) {
        await query(`UPDATE profiles SET is_public = TRUE, updated_at = NOW() WHERE user_id = $1`, [id]);
      }
    }

    if (approvalStatus === 'approved') {
      await query(
        `UPDATE profiles SET is_public = TRUE, updated_at = NOW()
         WHERE user_id = $1
           AND EXISTS (SELECT 1 FROM users WHERE id = $1 AND role = 'member')`,
        [id]
      );
      if (existing.rows[0].approval_status !== 'approved' && existing.rows[0].role === 'member') {
        const liveMessage = !paymentsEnabled()
          ? 'Your BOOK\'D HAUS application was approved. Your profile is now live — no payment is required.'
          : isComplimentary({ ...existing.rows[0], membership: nextMembership })
          ? 'Your BOOK\'D HAUS application was approved. Your profile is live, and it is complimentary — no payment is required.'
          : 'Your BOOK\'D HAUS application was approved. Your 7-day free trial has started — the full period is 1 month + 7 days from today. Your profile is now public.';
        const note = String(approvalNote || '').trim();
        void notify(
          id,
          'You\'re in — your profile is live',
          note ? `${liveMessage}\n\nNote from the team:\n${note}` : liveMessage,
          '/dashboard'
        );
      }
    } else if (approvalStatus === 'rejected' || approvalStatus === 'pending') {
      await query(
        `UPDATE profiles SET is_public = FALSE, updated_at = NOW() WHERE user_id = $1`,
        [id]
      );
      if (approvalStatus === 'rejected' && existing.rows[0].approval_status !== 'rejected') {
        const note = String(approvalNote || '').trim();
        const rejectMessage = note
          ? `Your BOOK'D HAUS application was not approved.\n\nNote from the team:\n${note}\n\nYou can contact us if you have questions.`
          : 'Your BOOK\'D HAUS application was not approved. You can contact us if you have questions.';
        void notify(
          id,
          'Update on your application',
          rejectMessage,
          '/contact',
          { ctaLabel: 'Contact us' }
        );
      }
    }

    const profileUpdates = [];
    const profileParams = [];

    if (fullName !== undefined) {
      if (!String(fullName || '').trim()) return res.status(400).json({ error: 'Full name is required' });
      profileParams.push(String(fullName).trim());
      profileUpdates.push(`full_name = $${profileParams.length}`);
    }
    if (professionalName !== undefined) {
      profileParams.push(String(professionalName || '').trim() || null);
      profileUpdates.push(`professional_name = $${profileParams.length}`);
    }
    if (country !== undefined) {
      profileParams.push(country ? String(country).trim() : null);
      profileUpdates.push(`country = $${profileParams.length}`);
    }
    if (city !== undefined) {
      profileParams.push(city ? String(city).trim() : null);
      profileUpdates.push(`city = $${profileParams.length}`);
    }
    if (bio !== undefined) {
      profileParams.push(bio ? String(bio).trim() : null);
      profileUpdates.push(`bio = $${profileParams.length}`);
    }
    if (instagram !== undefined) {
      profileParams.push(instagram ? String(instagram).trim() : null);
      profileUpdates.push(`instagram = $${profileParams.length}`);
    }
    if (phone !== undefined) {
      const nextPhone = phone ? String(phone).trim() : '';
      if (nextPhone && !/^[0-9+()]+$/.test(nextPhone)) {
        return res.status(400).json({ error: 'Phone may only contain numbers, +, (, and )' });
      }
      profileParams.push(nextPhone || null);
      profileUpdates.push(`phone = $${profileParams.length}`);
    }
    if (whatsapp !== undefined) {
      const nextWhatsapp = whatsapp ? String(whatsapp).trim() : '';
      if (nextWhatsapp && !/^[0-9+()]+$/.test(nextWhatsapp)) {
        return res.status(400).json({ error: 'WhatsApp may only contain numbers, +, (, and )' });
      }
      profileParams.push(nextWhatsapp || null);
      profileUpdates.push(`whatsapp = $${profileParams.length}`);
    }
    if (website !== undefined) {
      profileParams.push(website ? String(website).trim() : null);
      profileUpdates.push(`website = $${profileParams.length}`);
    }
    if (gender !== undefined) {
      profileParams.push(gender ? String(gender).trim() : null);
      profileUpdates.push(`gender = $${profileParams.length}`);
    }
    if (age !== undefined) {
      if (age === null || age === '') {
        profileParams.push(null);
      } else {
        const ageNum = Number(age);
        if (Number.isNaN(ageNum) || ageNum < 16 || ageNum > 100) {
          return res.status(400).json({ error: 'Age must be 16–100' });
        }
        profileParams.push(ageNum);
      }
      profileUpdates.push(`age = $${profileParams.length}`);
    }
    if (availability !== undefined) {
      profileParams.push(availability || null);
      profileUpdates.push(`availability = $${profileParams.length}`);
    }
    let nextCategoryIds = null;
    const hasCategoryUpdate =
      categorySlug !== undefined || req.body.categorySlugs !== undefined;
    if (hasCategoryUpdate) {
      const slugs = parseCategorySlugs({ categorySlug, categorySlugs: req.body.categorySlugs });
      if (!slugs.length) {
        profileParams.push(null);
        profileUpdates.push(`category_id = $${profileParams.length}`);
        nextCategoryIds = [];
      } else {
        const cats = await resolveCategoriesBySlugs(query, slugs, { allowBrand: true });
        nextCategoryIds = cats.map((c) => c.id);
        profileParams.push(nextCategoryIds[0]);
        profileUpdates.push(`category_id = $${profileParams.length}`);
      }
    }
    if (customFields !== undefined) {
      const normalized =
        customFields && typeof customFields === 'object' && !Array.isArray(customFields)
          ? customFields
          : {};
      profileParams.push(JSON.stringify(normalized));
      profileUpdates.push(`custom_fields = $${profileParams.length}::jsonb`);
    }

    if (profileUpdates.length) {
      profileParams.push(id);
      const profileRes = await query(
        `UPDATE profiles SET ${profileUpdates.join(', ')}, updated_at = NOW()
         WHERE user_id = $${profileParams.length}
         RETURNING id, full_name`,
        profileParams
      );
      if (!profileRes.rows[0]) {
        return res.status(404).json({ error: 'Profile not found for this user' });
      }
      await syncProfileCustomUrl(query, profileRes.rows[0].id, profileRes.rows[0].full_name);
      if (nextCategoryIds) {
        await replaceProfileCategories(query, profileRes.rows[0].id, nextCategoryIds);
      }
    }

    const updated = await fetchAdminUser(id);
    res.json(withSubscription(updated));
  } catch (err) {
    next(err);
  }
}

function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase();
}

function isValidEmail(value) {
  return !!value && value.includes('@') && value.includes('.') && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

async function createComplimentaryUser(req, res, next) {
  const {
    email,
    password,
    full_name: fullName,
    professional_name: professionalName,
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
    categorySlug,
    custom_fields: customFields,
  } = req.body || {};

  const nextEmail = normalizeEmail(email);
  const nextName = String(fullName || '').trim();
  const nextPassword = String(password || '');

  if (!isValidEmail(nextEmail)) {
    return res.status(400).json({ error: 'Valid email is required (must include @ and .)' });
  }
  if (!nextName) {
    return res.status(400).json({ error: 'Full name is required' });
  }
  if (nextPassword.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters' });
  }

  const membership = requestedMembership === 'premium' ? 'premium' : requestedMembership === 'basic' ? 'basic' : null;
  if (!membership) {
    return res.status(400).json({ error: 'Choose Starter or Premium plan' });
  }

  const nextPhone = phone ? String(phone).trim() : '';
  if (nextPhone && !/^[0-9+()]+$/.test(nextPhone)) {
    return res.status(400).json({ error: 'Phone may only contain numbers, +, (, and )' });
  }
  const nextWhatsapp = whatsapp ? String(whatsapp).trim() : '';
  if (nextWhatsapp && !/^[0-9+()]+$/.test(nextWhatsapp)) {
    return res.status(400).json({ error: 'WhatsApp may only contain numbers, +, (, and )' });
  }

  let ageNum = null;
  if (age !== undefined && age !== null && age !== '') {
    ageNum = Number(age);
    if (Number.isNaN(ageNum) || ageNum < 16 || ageNum > 100) {
      return res.status(400).json({ error: 'Age must be 16–100' });
    }
  }

  let client;
  try {
    const existing = await query('SELECT id FROM users WHERE email = $1', [nextEmail]);
    if (existing.rows[0]) {
      return res.status(409).json({ error: 'Email already in use' });
    }

    let categoryId = null;
    let categoryIds = [];
    let categoryFields = [];
    const createSlugs = parseCategorySlugs({ categorySlug, categorySlugs: req.body.categorySlugs });
    if (createSlugs.length) {
      const cats = await resolveCategoriesBySlugs(query, createSlugs, { allowBrand: false });
      categoryIds = cats.map((c) => c.id);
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

    const incomingCustom = customFields && typeof customFields === 'object' && !Array.isArray(customFields)
      ? customFields
      : {};
    const normalizedCustom = {};
    for (const field of categoryFields) {
      const raw = incomingCustom[field.field_key];
      const value = raw == null ? '' : String(raw).trim();
      if (field.is_required && !value) {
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

    const hash = await bcrypt.hash(nextPassword, 12);
    client = await getClient();
    await client.query('BEGIN');

    const userRes = await client.query(
      `INSERT INTO users (email, password_hash, role, membership, is_complimentary, approval_status, is_active, is_verified, reviewed_at)
       VALUES ($1, $2, 'member', $3, TRUE, 'approved', TRUE, FALSE, NOW())
       RETURNING id`,
      [nextEmail, hash, membership]
    );
    const userId = userRes.rows[0].id;

    const profileRes = await client.query(
      `INSERT INTO profiles (
         user_id, category_id, full_name, professional_name, is_public,
         country, city, bio, instagram, phone, whatsapp, website, gender, age, custom_fields
       )
       VALUES ($1, $2, $3, $4, TRUE, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::jsonb)
       RETURNING id`,
      [
        userId,
        categoryId,
        nextName,
        String(professionalName || '').trim() || nextName,
        country ? String(country).trim() : null,
        city ? String(city).trim() : null,
        bio ? String(bio).trim() : null,
        instagram ? String(instagram).trim() : null,
        nextPhone || null,
        nextWhatsapp || null,
        website ? String(website).trim() : null,
        gender ? String(gender).trim() : null,
        ageNum,
        JSON.stringify(normalizedCustom),
      ]
    );
    await syncProfileCustomUrl(client.query.bind(client), profileRes.rows[0].id, nextName);
    if (categoryIds.length) {
      await replaceProfileCategories(client.query.bind(client), profileRes.rows[0].id, categoryIds);
    }

    await client.query('COMMIT');

    void emailUser(
      userId,
      'Your complimentary profile is live',
      `A complimentary BOOK'D HAUS ${membership === 'premium' ? 'Premium' : 'Starter'} profile was created for you. Your profile is public and you do not need to pay. Log in with this email and the password you were given.`,
      '/dashboard'
    );

    const created = await fetchAdminUser(userId);
    res.status(201).json(withSubscription(created));
  } catch (err) {
    if (client) {
      try {
        await client.query('ROLLBACK');
      } catch {
        /* ignore rollback errors */
      }
    }
    if (err.code === '23505') return res.status(409).json({ error: 'Email already in use' });
    next(err);
  } finally {
    client?.release();
  }
}

async function remindUserSubscription(req, res, next) {
  try {
    await remindSubscription(req.params.id);
    const user = await fetchAdminUser(req.params.id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(withSubscription(user));
  } catch (err) {
    next(err);
  }
}

async function endUserSubscription(req, res, next) {
  try {
    await endSubscription(req.params.id, { notifyUser: true, endedBy: 'admin' });
    const user = await fetchAdminUser(req.params.id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(withSubscription(user));
  } catch (err) {
    next(err);
  }
}

function requireFreeMode() {
  if (paymentsEnabled()) {
    const err = new Error('Payments are on — members must renew to be shown again.');
    err.status = 400;
    throw err;
  }
}

async function republishProfiles(userIds) {
  if (!userIds.length) return [];
  const result = await query(
    `UPDATE profiles p
     SET is_public = TRUE, updated_at = NOW()
     FROM users u
     WHERE p.user_id = u.id
       AND u.id = ANY($1::uuid[])
       AND ${HIDDEN_FOR_PAYMENT_SQL}
     RETURNING u.id AS user_id`,
    [userIds]
  );
  for (const row of result.rows) {
    void notify(
      row.user_id,
      'Your profile is public again',
      'Good news — BOOK\'D HAUS is free right now. Your profile is back on the site, no payment needed.',
      '/dashboard'
    );
  }
  return result.rows.map((r) => r.user_id);
}

/** POST /admin/users/:id/republish — show one payment-hidden profile again. */
async function republishUser(req, res, next) {
  try {
    requireFreeMode();
    const done = await republishProfiles([req.params.id]);
    if (!done.length) {
      return res.status(400).json({ error: 'This profile is not hidden because of an unpaid plan.' });
    }
    const user = await fetchAdminUser(req.params.id);
    res.json(withSubscription(user));
  } catch (err) {
    next(err);
  }
}

/** POST /admin/users/republish-hidden — show every payment-hidden profile again. */
async function republishAllHidden(req, res, next) {
  try {
    requireFreeMode();
    const ids = await query(
      `SELECT u.id FROM users u
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE ${HIDDEN_FOR_PAYMENT_SQL}`
    );
    const done = await republishProfiles(ids.rows.map((r) => r.id));
    res.json({ republished: done.length });
  } catch (err) {
    next(err);
  }
}

async function deleteUser(req, res, next) {
  const { id } = req.params;

  if (req.user?.id === id) {
    return res.status(400).json({ error: 'You cannot delete your own account' });
  }

  let client;
  try {
    client = await getClient();
    const existing = await client.query('SELECT id, role, email FROM users WHERE id = $1', [id]);
    if (!existing.rows[0]) return res.status(404).json({ error: 'User not found' });
    if (existing.rows[0].role === 'admin') {
      return res.status(400).json({ error: 'Admin accounts cannot be deleted' });
    }

    await client.query('BEGIN');

    const conversations = await client.query(
      `SELECT conversation_id FROM conversation_participants WHERE user_id = $1`,
      [id]
    );
    const conversationIds = conversations.rows.map((row) => row.conversation_id);

    await client.query(`DELETE FROM analytics_events WHERE user_id = $1`, [id]);
    await client.query(`DELETE FROM users WHERE id = $1`, [id]);

    if (conversationIds.length) {
      await client.query(
        `DELETE FROM conversations c
         WHERE c.id = ANY($1::uuid[])
           AND NOT EXISTS (
             SELECT 1 FROM conversation_participants cp WHERE cp.conversation_id = c.id
           )`,
        [conversationIds]
      );
    }

    await client.query('COMMIT');
    res.json({ deleted: true, id, email: existing.rows[0].email });
  } catch (err) {
    if (client) {
      try {
        await client.query('ROLLBACK');
      } catch {
        /* ignore rollback errors */
      }
    }
    next(err);
  } finally {
    client?.release();
  }
}

function excelEscape(value) {
  return String(value ?? '')
    // Strip control chars that are invalid in XML (keeps tab, LF, CR).
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Builds an Excel 2003 XML workbook (opens in Excel, Numbers and Google Sheets).
 * `columns` is a list of { header, value(row), type? } — type 'Number' for numeric cells.
 */
function buildExcelXml(sheetName, columns, rows) {
  const headerCells = columns
    .map((col) => `<Cell ss:StyleID="h"><Data ss:Type="String">${excelEscape(col.header)}</Data></Cell>`)
    .join('');
  const rowsXml = rows.map((row) => {
    const cells = columns.map((col) => {
      let value = col.value(row);
      if (value instanceof Date) value = value.toISOString().replace('T', ' ').slice(0, 19);
      if (typeof value === 'boolean') value = value ? 'Yes' : 'No';
      if (col.type === 'Number' && value !== null && value !== undefined && value !== '' && !Number.isNaN(Number(value))) {
        return `<Cell><Data ss:Type="Number">${Number(value)}</Data></Cell>`;
      }
      return `<Cell><Data ss:Type="String">${excelEscape(value)}</Data></Cell>`;
    }).join('');
    return `<Row>${cells}</Row>`;
  }).join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
<Styles><Style ss:ID="h"><Font ss:Bold="1"/></Style></Styles>
<Worksheet ss:Name="${excelEscape(sheetName)}"><Table>
<Row>${headerCells}</Row>
${rowsXml}
</Table></Worksheet>
</Workbook>`;
}

function sendExcel(res, filename, xml) {
  res.setHeader('Content-Type', 'application/vnd.ms-excel; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(xml);
}

function exportDateStamp() {
  return new Date().toISOString().slice(0, 10);
}

async function exportClientsExcel(_req, res, next) {
  try {
    const result = await query(
      `SELECT
         p.full_name,
         p.professional_name,
         u.email,
         p.phone,
         p.whatsapp,
         u.membership,
         u.approval_status,
         u.is_active,
         u.created_at,
         u.last_login_at
       FROM users u
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE u.role = 'brand'
       ORDER BY u.created_at DESC`
    );

    const columns = [
      { header: 'Name', value: (r) => r.full_name },
      { header: 'Professional Name', value: (r) => r.professional_name },
      { header: 'Email', value: (r) => r.email },
      { header: 'Phone', value: (r) => r.phone },
      { header: 'WhatsApp', value: (r) => r.whatsapp },
      { header: 'Membership', value: (r) => r.membership },
      { header: 'Status', value: (r) => r.approval_status },
      { header: 'Active', value: (r) => !!r.is_active },
      { header: 'Created', value: (r) => r.created_at },
      { header: 'Last Login', value: (r) => r.last_login_at },
    ];

    sendExcel(res, 'bookd-clients.xls', buildExcelXml('Clients', columns, result.rows));
  } catch (err) {
    next(err);
  }
}

/**
 * Exports every creator/talent (and optionally clients) with all profile data, one row per user.
 * Query params mirror the Users list: approval_status (pending|approved|rejected), role (member|brand|all).
 */
async function exportUsersExcel(req, res, next) {
  try {
    const { approval_status: approvalStatus, role } = req.query;
    const params = [];
    const where = [`u.role <> 'admin'`];

    if (role === 'brand' || role === 'member') {
      params.push(role);
      where.push(`u.role = $${params.length}`);
    } else if (role !== 'all') {
      where.push(`u.role = 'member'`);
    }
    if (approvalStatus && APPROVAL_STATUSES.includes(approvalStatus)) {
      params.push(approvalStatus);
      where.push(`u.approval_status = $${params.length}`);
    }

    const result = await query(
      `SELECT ${USER_SELECT},
         p.show_numbers_public,
         u.terms_accepted_at,
         u.terms_version,
         (
           SELECT COUNT(*)::int FROM portfolio_items pi
           WHERE pi.profile_id = p.id AND pi.media_type = 'video'
         ) AS portfolio_video_count
       FROM users u
       LEFT JOIN profiles p ON p.user_id = u.id
       LEFT JOIN categories c ON c.id = p.category_id
       WHERE ${where.join(' AND ')}
       ORDER BY u.created_at DESC`,
      params
    );
    const users = await attachCategoriesToUsers(result.rows);

    // One column per category-specific field (height, shoe size, equipment...) found in the data.
    const customKeys = [];
    for (const u of users) {
      const fields = u.custom_fields && typeof u.custom_fields === 'object' ? u.custom_fields : {};
      for (const key of Object.keys(fields)) {
        if (!customKeys.includes(key)) customKeys.push(key);
      }
    }
    customKeys.sort();
    const prettyKey = (key) => key.replace(/[_-]+/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase());

    const siteUrl = String(config.appUrl || '').replace(/\/+$/, '');
    const columns = [
      { header: 'Full Name', value: (r) => r.full_name },
      { header: 'Professional Name', value: (r) => r.professional_name },
      { header: 'Email', value: (r) => r.email },
      { header: 'Phone', value: (r) => r.phone },
      { header: 'WhatsApp', value: (r) => r.whatsapp },
      { header: 'Show Numbers Publicly', value: (r) => !!r.show_numbers_public },
      { header: 'Instagram', value: (r) => r.instagram },
      { header: 'Website', value: (r) => r.website },
      { header: 'Role', value: (r) => (r.role === 'brand' ? 'Client' : 'Creative / Talent') },
      {
        header: 'Categories',
        value: (r) => (r.category_names && r.category_names.length ? r.category_names.join(', ') : r.category_name),
      },
      { header: 'Plan', value: (r) => (r.role === 'brand' ? '' : (r.membership === 'premium' ? 'Premium' : 'Starter')) },
      { header: 'Approval Status', value: (r) => r.approval_status },
      { header: 'Admin Note / Rejection Reason', value: (r) => r.approval_note },
      { header: 'Reviewed At', value: (r) => r.reviewed_at },
      { header: 'Verified', value: (r) => !!r.is_verified },
      { header: 'Active', value: (r) => !!r.is_active },
      { header: 'Public on Site', value: (r) => !!r.is_public },
      { header: 'Country', value: (r) => r.country },
      { header: 'City', value: (r) => r.city },
      { header: 'Gender', value: (r) => r.gender },
      { header: 'Age', value: (r) => r.age, type: 'Number' },
      { header: 'Bio', value: (r) => r.bio },
      { header: 'Has Profile Photo', value: (r) => !!String(r.profile_photo_url || '').trim() },
      { header: 'Portfolio Images', value: (r) => r.portfolio_image_count || 0, type: 'Number' },
      { header: 'Portfolio PDFs', value: (r) => r.portfolio_pdf_count || 0, type: 'Number' },
      { header: 'Video Links', value: (r) => r.portfolio_video_count || 0, type: 'Number' },
      {
        header: 'Profile URL',
        value: (r) => (r.role === 'member' && r.profile_id
          ? `${siteUrl}${profilePublicPath(r.full_name, r.profile_id)}`
          : ''),
      },
      ...customKeys.map((key) => ({
        header: prettyKey(key),
        value: (r) => (r.custom_fields && typeof r.custom_fields === 'object' ? r.custom_fields[key] : ''),
      })),
      { header: 'Terms Accepted At', value: (r) => r.terms_accepted_at },
      { header: 'Terms Version', value: (r) => r.terms_version },
      { header: 'Joined', value: (r) => r.created_at },
      { header: 'Last Login', value: (r) => r.last_login_at },
      { header: 'User ID', value: (r) => r.id },
    ];

    const statusPart = approvalStatus && APPROVAL_STATUSES.includes(approvalStatus) ? `-${approvalStatus}` : '';
    sendExcel(
      res,
      `bookd-users${statusPart}-${exportDateStamp()}.xls`,
      buildExcelXml('Users', columns, users)
    );
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listUsers,
  getUser,
  updateUser,
  createComplimentaryUser,
  deleteUser,
  exportClientsExcel,
  exportUsersExcel,
  remindUserSubscription,
  endUserSubscription,
  republishUser,
  republishAllHidden,
};
