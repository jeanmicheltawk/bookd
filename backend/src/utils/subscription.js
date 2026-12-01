const { query } = require('../config/db');
const { notify } = require('./notify');
const { emailAdmin, dashboardUrl, cta } = require('./mailer');
const config = require('../config');

/**
 * FREE MODE (payments switched off — see config.payments.enabled).
 * While payments are off, every member is treated as complimentary (no card payment, no trial,
 * no expiry) and keeps the plan stored on the account: self-signups are on Starter, profiles the
 * admin adds can be Starter or Premium. Admin approval is still required to go public.
 * The paid logic below is kept as-is so payments can be switched back on later.
 */
function paymentsEnabled() {
  return !!config.payments?.enabled;
}

function isFreeModeMember(user) {
  if (paymentsEnabled() || !user) return false;
  return !user.role || user.role === 'member';
}

/** Plan a member is on in free mode: Premium only if set to Premium, otherwise Starter. */
function freeModePlan(user) {
  return user?.membership === 'premium' ? 'premium' : 'basic';
}

const PAID_MEMBERSHIPS = ['basic', 'premium'];
const TRIAL_DAYS = 7;
const PAYMENT_REMINDER_DAYS = 5;
const PERIOD_SQL = `NOW() + INTERVAL '1 month 7 days'`;
const TRIAL_SQL = `NOW() + INTERVAL '7 days'`;

function isPaidPlan(membership) {
  return PAID_MEMBERSHIPS.includes(membership);
}

function isComplimentaryPlan(membership) {
  return membership === 'free';
}

function isComplimentary(user) {
  if (!user) return false;
  if (isFreeModeMember(user)) return true;
  return isComplimentaryRecord(user);
}

/** Complimentary as stored on the account (admin-granted), ignoring free mode. */
function isComplimentaryRecord(user) {
  if (!user) return false;
  const flag = user.is_complimentary;
  if (flag === true || flag === 't' || flag === 'true' || flag === 1 || flag === '1') return true;
  return isComplimentaryPlan(user.membership);
}

function planLabel(membership) {
  if (membership === 'premium') return 'Premium plan';
  if (membership === 'basic') return 'Starter plan';
  if (membership === 'free') return 'Complimentary';
  return membership || 'plan';
}

function toTime(value) {
  if (!value) return null;
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? null : time;
}

function daysFromNow(value) {
  const time = toTime(value);
  if (time == null) return null;
  return Math.ceil((time - Date.now()) / (24 * 60 * 60 * 1000));
}

function daysRemainingExact(value) {
  const time = toTime(value);
  if (time == null) return null;
  return (time - Date.now()) / (24 * 60 * 60 * 1000);
}

function isPaidActive(user) {
  if (user?.role && user.role !== 'member') return false;
  if (user.approval_status && user.approval_status !== 'approved') return false;
  if (isComplimentary(user)) {
    return isPaidPlan(user.membership) || isComplimentaryPlan(user.membership);
  }
  if (!isPaidPlan(user?.membership)) return false;
  const ends = toTime(user.membership_ends_at);
  if (ends == null) return false;
  return ends > Date.now();
}

function effectiveMembership(user) {
  if (isFreeModeMember(user)) {
    return user.approval_status && user.approval_status !== 'approved' ? 'free' : freeModePlan(user);
  }
  return isPaidActive(user) ? user.membership : 'free';
}

function subscriptionStatus(user) {
  if (user?.role && user.role !== 'member') return 'none';
  if (isComplimentary(user)) {
    if (user.approval_status && user.approval_status !== 'approved') return 'none';
    return 'complimentary';
  }
  if (!isPaidPlan(user?.membership)) return 'none';
  const ends = toTime(user.membership_ends_at);
  if (ends == null) return 'none';
  if (ends <= Date.now()) return 'expired';
  const trialEnds = toTime(user.membership_trial_ends_at);
  if (trialEnds != null && trialEnds > Date.now()) return 'trial';
  const daysLeft = daysFromNow(user.membership_ends_at);
  if (daysLeft != null && daysLeft <= PAYMENT_REMINDER_DAYS) return 'ending_soon';
  return 'active';
}

/** First payment (pending application) or renewal starting 5 days before the period ends. */
function isPaymentDue(user) {
  if (!user || (user.role && user.role !== 'member')) return false;
  if (isComplimentary(user) || !isPaidPlan(user.membership)) return false;
  if (user.approval_status === 'pending') return true;
  if (user.approval_status && user.approval_status !== 'approved') return false;
  const status = subscriptionStatus(user);
  return status === 'ending_soon' || status === 'expired' || status === 'none';
}

function withSubscription(user) {
  if (!user) return user;
  if (isFreeModeMember(user)) {
    const approved = !user.approval_status || user.approval_status === 'approved';
    const plan = freeModePlan(user);
    return {
      ...user,
      is_complimentary: true,
      effective_membership: approved ? plan : 'free',
      subscription: {
        plan,
        plan_label: planLabel(plan),
        status: approved ? 'complimentary' : 'none',
        started_at: null,
        trial_ends_at: null,
        ends_at: null,
        days_remaining: null,
        in_trial: false,
        can_end: false,
        needs_reminder: false,
        payment_due: false,
      },
    };
  }
  if (user.approval_status && user.approval_status !== 'approved') {
    return {
      ...user,
      effective_membership: 'free',
      subscription: {
        plan: user.membership,
        plan_label: planLabel(user.membership),
        status: 'none',
        started_at: null,
        trial_ends_at: null,
        ends_at: null,
        days_remaining: null,
        in_trial: false,
        can_end: false,
        needs_reminder: false,
        payment_due: isPaymentDue(user),
      },
    };
  }
  const status = subscriptionStatus(user);
  const daysRemaining = daysFromNow(user.membership_ends_at);
  return {
    ...user,
    effective_membership: effectiveMembership(user),
    subscription: {
      plan: user.membership,
      plan_label: planLabel(user.membership),
      status,
      started_at: user.membership_started_at || null,
      trial_ends_at: user.membership_trial_ends_at || null,
      ends_at: user.membership_ends_at || null,
      days_remaining: daysRemaining,
      in_trial: status === 'trial',
      can_end: status === 'trial',
      needs_reminder: status === 'trial' || status === 'ending_soon',
      payment_due: isPaymentDue(user),
    },
  };
}

function formatEndDate(value) {
  if (!value) return '';
  return new Date(value).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function paymentReminderBody(user) {
  const endDate = formatEndDate(user.membership_ends_at);
  const days = daysFromNow(user.membership_ends_at);
  const when =
    days == null ? `on ${endDate}`
    : days <= 0 ? `today (${endDate})`
    : days === 1 ? `tomorrow (${endDate})`
    : `in ${days} days (${endDate})`;
  return `Your ${planLabel(user.membership)} ends ${when}. Open Pay in your dashboard and tap Pay by card to renew.`;
}

async function startPaidPeriod(userId, exec = query) {
  const result = await exec(
    `UPDATE users SET
       membership_started_at = NOW(),
       membership_trial_ends_at = ${TRIAL_SQL},
       membership_ends_at = ${PERIOD_SQL},
       membership_reminder_sent_at = NULL,
       updated_at = NOW()
     WHERE id = $1
     RETURNING membership_started_at, membership_trial_ends_at, membership_ends_at`,
    [userId]
  );
  return result.rows[0] || null;
}

async function clearPaidPeriod(userId, exec = query) {
  await exec(
    `UPDATE users SET
       membership_started_at = NULL,
       membership_trial_ends_at = NULL,
       membership_ends_at = NULL,
       membership_reminder_sent_at = NULL,
       updated_at = NOW()
     WHERE id = $1`,
    [userId]
  );
}

async function hidePublicProfile(userId) {
  await query(
    `UPDATE profiles SET is_public = FALSE, updated_at = NOW() WHERE user_id = $1`,
    [userId]
  );
}

async function sendDuePaymentReminders() {
  if (!paymentsEnabled()) return [];
  const result = await query(
    `UPDATE users
     SET membership_reminder_sent_at = NOW(), updated_at = NOW()
     WHERE role = 'member'
       AND membership IN ('basic', 'premium')
       AND COALESCE(is_complimentary, FALSE) = FALSE
       AND is_active = TRUE
       AND COALESCE(approval_status, 'approved') = 'approved'
       AND membership_ends_at IS NOT NULL
       AND membership_ends_at > NOW()
       AND membership_ends_at <= NOW() + INTERVAL '${PAYMENT_REMINDER_DAYS} days'
       AND (
         membership_reminder_sent_at IS NULL
         OR (membership_started_at IS NOT NULL AND membership_reminder_sent_at < membership_started_at)
       )
     RETURNING id, membership, membership_ends_at`
  );

  for (const row of result.rows) {
    void notify(
      row.id,
      'Time to pay your subscription',
      paymentReminderBody(row),
      '/dashboard/pay'
    );
  }

  return result.rows;
}

async function expireOverdueSubscriptions() {
  // Free mode: nothing expires and nobody is asked to pay.
  if (!paymentsEnabled()) return [];
  await sendDuePaymentReminders();
  const result = await query(
    `UPDATE profiles p
     SET is_public = FALSE, updated_at = NOW()
     FROM users u
     WHERE p.user_id = u.id
       AND u.role = 'member'
       AND u.membership IN ('basic', 'premium')
       AND COALESCE(u.is_complimentary, FALSE) = FALSE
       AND u.membership_ends_at IS NOT NULL
       AND u.membership_ends_at <= NOW()
       AND p.is_public = TRUE
     RETURNING u.id AS user_id, u.membership`
  );

  for (const row of result.rows) {
    void notify(
      row.user_id,
      'Subscription ended',
      `Your ${planLabel(row.membership)} period has ended (1 month + 7-day trial). Your profile is no longer public. Choose a plan to continue.`,
      '/dashboard/pay'
    );
  }

  return result.rows;
}

const RENEWAL_SQL = `NOW() + INTERVAL '1 month'`;

async function applyPremiumUpgrade(userId, purpose, exec = query) {
  const existing = await exec(
    `SELECT id, role, membership, approval_status, membership_ends_at
     FROM users WHERE id = $1`,
    [userId]
  );
  const user = existing.rows[0];
  if (!user || user.role !== 'member') {
    const err = new Error('Only members can upgrade to Premium.');
    err.status = 400;
    throw err;
  }

  await exec(
    `UPDATE users SET membership = 'premium', updated_at = NOW()
     WHERE id = $1 AND membership = 'basic'`,
    [userId]
  );

  if (user.approval_status !== 'approved') {
    return { membership: 'premium', membership_ends_at: null };
  }

  if (purpose === 'upgrade_topup') {
    await exec(`UPDATE profiles SET is_public = TRUE, updated_at = NOW() WHERE user_id = $1`, [userId]);
    return { membership: 'premium', membership_ends_at: user.membership_ends_at };
  }

  const result = await exec(
    `UPDATE users SET
       membership_ends_at = GREATEST(COALESCE(membership_ends_at, NOW()), NOW() + INTERVAL '1 month'),
       membership_reminder_sent_at = NULL,
       updated_at = NOW()
     WHERE id = $1
     RETURNING membership_started_at, membership_trial_ends_at, membership_ends_at`,
    [userId]
  );
  await exec(`UPDATE profiles SET is_public = TRUE, updated_at = NOW() WHERE user_id = $1`, [userId]);
  return { membership: 'premium', ...(result.rows[0] || {}) };
}

async function extendPaidPeriod(userId, exec = query) {
  const existing = await exec(
    `SELECT id, role, membership, membership_ends_at, approval_status
     FROM users WHERE id = $1`,
    [userId]
  );
  const user = existing.rows[0];
  if (!user || user.role !== 'member' || !isPaidPlan(user.membership)) {
    const err = new Error('This account has no paid plan to renew');
    err.status = 400;
    throw err;
  }

  const ends = toTime(user.membership_ends_at);
  const stillActive = ends != null && ends > Date.now();
  const result = await exec(
    stillActive
      ? `UPDATE users SET
           membership_ends_at = membership_ends_at + INTERVAL '1 month',
           membership_reminder_sent_at = NULL,
           updated_at = NOW()
         WHERE id = $1
         RETURNING membership_started_at, membership_trial_ends_at, membership_ends_at`
      : `UPDATE users SET
           membership_started_at = NOW(),
           membership_trial_ends_at = NOW(),
           membership_ends_at = ${RENEWAL_SQL},
           membership_reminder_sent_at = NULL,
           updated_at = NOW()
         WHERE id = $1
         RETURNING membership_started_at, membership_trial_ends_at, membership_ends_at`,
    [userId]
  );

  if (user.approval_status === 'approved') {
    await exec(`UPDATE profiles SET is_public = TRUE, updated_at = NOW() WHERE user_id = $1`, [userId]);
  }

  return result.rows[0] || null;
}

async function endSubscription(userId, { notifyUser = true, endedBy = 'admin' } = {}) {
  const existing = await query(
    `SELECT u.id, u.email, u.role, u.membership, u.membership_ends_at, u.membership_trial_ends_at, u.membership_started_at,
            p.full_name, p.professional_name
     FROM users u
     LEFT JOIN profiles p ON p.user_id = u.id
     WHERE u.id = $1`,
    [userId]
  );
  const user = existing.rows[0];
  if (!user) {
    const err = new Error('User not found');
    err.status = 404;
    throw err;
  }
  if (user.role !== 'member' || subscriptionStatus(user) !== 'trial') {
    const err = new Error('You can only end a subscription during the 7-day free trial.');
    err.status = 400;
    throw err;
  }

  await query(
    `UPDATE users SET
       membership_ends_at = NOW(),
       membership_trial_ends_at = CASE
         WHEN membership_trial_ends_at IS NULL THEN NOW()
         ELSE LEAST(membership_trial_ends_at, NOW())
       END,
       updated_at = NOW()
     WHERE id = $1`,
    [userId]
  );
  await hidePublicProfile(userId);

  const name = user.professional_name || user.full_name || user.email;
  const plan = planLabel(user.membership);
  const cancelledAt = new Date().toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  const cancelledBy = endedBy === 'self' ? 'self' : 'admin';

  await query(
    `INSERT INTO subscription_cancellations
       (user_id, email, full_name, professional_name, plan, cancelled_by)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [user.id, user.email, user.full_name || null, user.professional_name || null, user.membership, cancelledBy]
  );

  void emailAdmin(
    'Subscription cancelled',
    [
      `${name} cancelled their ${plan} during the 7-day free trial.`,
      `Email: ${user.email}`,
      `Plan: ${plan}`,
      `Cancelled: ${cancelledAt}`,
      `Cancelled by: ${cancelledBy === 'self' ? 'member' : 'admin'}`,
    ].join('\n'),
    cta(dashboardUrl('/admin/cancellations'), 'Open cancelled subscriptions')
  );

  if (notifyUser) {
    const body =
      endedBy === 'self'
        ? `You ended your ${plan} 7-day free trial. Your profile is no longer public.`
        : `Your ${plan} 7-day free trial was ended. Your profile is no longer public. Contact us if you want to renew.`;
    void notify(userId, 'Subscription ended', body, '/dashboard/pay');
  }

  const updated = await query(
    `SELECT id, membership, membership_started_at, membership_trial_ends_at, membership_ends_at
     FROM users WHERE id = $1`,
    [userId]
  );
  return withSubscription(updated.rows[0]);
}

async function remindSubscription(userId) {
  if (!paymentsEnabled()) {
    // Free mode: never send payment / renewal reminders.
    const err = new Error('Payments are switched off — there is nothing to remind.');
    err.status = 400;
    throw err;
  }
  const result = await query(
    `SELECT id, role, membership, membership_ends_at, membership_trial_ends_at, membership_started_at
     FROM users WHERE id = $1`,
    [userId]
  );
  const user = result.rows[0];
  if (!user) {
    const err = new Error('User not found');
    err.status = 404;
    throw err;
  }
  if (user.role !== 'member' || !isPaidPlan(user.membership) || !user.membership_ends_at) {
    const err = new Error('This account has no subscription to remind');
    err.status = 400;
    throw err;
  }

  const status = subscriptionStatus(user);
  const endDate = new Date(user.membership_ends_at).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const trialDate = user.membership_trial_ends_at
    ? new Date(user.membership_trial_ends_at).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : null;

  let body;
  if (status === 'expired') {
    body = `Your ${planLabel(user.membership)} ended on ${endDate}. Open Pay in your dashboard and tap Pay by card to renew.`;
  } else if (status === 'trial') {
    body = `Your 7-day free trial for ${planLabel(user.membership)} ends on ${trialDate}. The full period (1 month + 7 days) ends on ${endDate}.`;
  } else {
    body = paymentReminderBody(user);
  }

  await notify(userId, 'Subscription reminder', body, '/dashboard/pay');
  return withSubscription(user);
}

async function loadUserSubscription(userId) {
  const result = await query(
    `SELECT id, role, membership, approval_status, is_complimentary, membership_started_at, membership_trial_ends_at, membership_ends_at
     FROM users WHERE id = $1`,
    [userId]
  );
  return result.rows[0] ? withSubscription(result.rows[0]) : null;
}

module.exports = {
  paymentsEnabled,
  isFreeModeMember,
  freeModePlan,
  PAID_MEMBERSHIPS,
  TRIAL_DAYS,
  PAYMENT_REMINDER_DAYS,
  PERIOD_SQL,
  TRIAL_SQL,
  isPaidPlan,
  isComplimentaryPlan,
  isComplimentary,
  isComplimentaryRecord,
  isPaidActive,
  planLabel,
  effectiveMembership,
  subscriptionStatus,
  isPaymentDue,
  daysRemainingExact,
  withSubscription,
  startPaidPeriod,
  applyPremiumUpgrade,
  extendPaidPeriod,
  clearPaidPeriod,
  sendDuePaymentReminders,
  expireOverdueSubscriptions,
  endSubscription,
  remindSubscription,
  loadUserSubscription,
};
