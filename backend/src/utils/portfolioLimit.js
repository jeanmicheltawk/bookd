const fs = require('fs');
const path = require('path');
const { query } = require('../config/db');
const { effectiveMembership, isFreeModeMember, freeModePlan } = require('./subscription');

const STARTER_FILE_LIMIT = 10;
const STARTER_LINK_LIMIT = 10;
const PREMIUM_FILE_LIMIT = 35;
const PREMIUM_LINK_LIMIT = 15;

// Application requirement before a creator can be approved: 5+ images OR 1+ PDF.
const MIN_APPLICATION_IMAGES = 5;
const MIN_APPLICATION_PDFS = 1;

/**
 * @param applying true while the application is still pending/rejected — applicants may
 * upload a PDF on any plan, because one PDF is enough to meet the application requirement.
 */
function portfolioCapsFor(membership, applying = false) {
  if (membership === 'premium') {
    return { files: PREMIUM_FILE_LIMIT, links: PREMIUM_LINK_LIMIT, allowPdf: true };
  }
  return { files: STARTER_FILE_LIMIT, links: STARTER_LINK_LIMIT, allowPdf: !!applying };
}

/** Counts a user's portfolio images/PDFs and checks the application requirement + profile photo. */
async function applicationReadiness(userId) {
  const res = await query(
    `SELECT
       p.profile_photo_url,
       COUNT(pi.id) FILTER (
         WHERE pi.media_type = 'pdf' OR COALESCE(pi.url, '') ~* '\\.pdf([?#]|$)'
       )::int AS pdfs,
       COUNT(pi.id) FILTER (
         WHERE pi.media_type <> 'video' AND pi.media_type <> 'pdf' AND COALESCE(pi.url, '') !~* '\\.pdf([?#]|$)'
       )::int AS images
     FROM profiles p
     LEFT JOIN portfolio_items pi ON pi.profile_id = p.id
     WHERE p.user_id = $1
     GROUP BY p.id`,
    [userId]
  );
  const row = res.rows[0] || {};
  const images = row.images || 0;
  const pdfs = row.pdfs || 0;
  const hasPhoto = !!String(row.profile_photo_url || '').trim();
  const portfolioMet = images >= MIN_APPLICATION_IMAGES || pdfs >= MIN_APPLICATION_PDFS;
  return { hasPhoto, images, pdfs, portfolioMet, ready: hasPhoto && portfolioMet };
}

function unlinkExtra(extraFile) {
  if (extraFile?.path && fs.existsSync(extraFile.path)) fs.unlinkSync(extraFile.path);
}

function isPdfFile(file) {
  if (!file) return false;
  const mime = (file.mimetype || '').toLowerCase();
  const ext = path.extname(file.originalname || '').toLowerCase();
  return mime === 'application/pdf' || mime === 'application/x-pdf' || ext === '.pdf';
}

function fileLimitMessage(membership, caps) {
  if (membership === 'premium') {
    return `Premium plan allows up to ${caps.files} portfolio images/PDFs.`;
  }
  return `Starter plan allows ${caps.files} portfolio images. Upgrade to Premium plan for ${PREMIUM_FILE_LIMIT} images/PDFs.`;
}

function linkLimitMessage(membership, caps) {
  if (membership === 'premium') {
    return `Premium plan allows up to ${caps.links} video links.`;
  }
  return `Starter plan allows ${caps.links} video links. Upgrade to Premium plan for ${PREMIUM_LINK_LIMIT}.`;
}

async function assertPortfolioCapacity(userId, { extraFile, kind } = {}) {
  const userRes = await query(
    `SELECT role, membership, approval_status, is_complimentary, membership_ends_at
     FROM users WHERE id = $1`,
    [userId]
  );
  const member = userRes.rows[0] || {};
  // Free mode: portfolio space follows the member's plan (Starter for signups), even while pending.
  const membership = isFreeModeMember(member) ? freeModePlan(member) : effectiveMembership(member);
  const applying = member.role === 'member' && member.approval_status && member.approval_status !== 'approved';
  const caps = portfolioCapsFor(membership, applying);
  const itemKind = kind === 'video' ? 'video' : 'file';

  const profileRes = await query('SELECT id FROM profiles WHERE user_id = $1', [userId]);
  const profile = profileRes.rows[0];
  if (!profile) {
    unlinkExtra(extraFile);
    return { error: { status: 404, message: 'Profile not found' } };
  }

  if (itemKind === 'file' && !caps.allowPdf && isPdfFile(extraFile)) {
    unlinkExtra(extraFile);
    return {
      error: {
        status: 403,
        message: 'Starter plan allows images only. Upgrade to Premium plan to upload PDFs.',
      },
    };
  }

  const countRes = await query(
    `SELECT
       COUNT(*) FILTER (WHERE media_type = 'video')::int AS links,
       COUNT(*) FILTER (WHERE media_type <> 'video')::int AS files
     FROM portfolio_items WHERE profile_id = $1`,
    [profile.id]
  );
  const files = countRes.rows[0].files;
  const links = countRes.rows[0].links;

  if (itemKind === 'video') {
    if (links >= caps.links) {
      unlinkExtra(extraFile);
      return { error: { status: 403, message: linkLimitMessage(membership, caps) } };
    }
  } else if (files >= caps.files) {
    unlinkExtra(extraFile);
    return { error: { status: 403, message: fileLimitMessage(membership, caps) } };
  }

  return { profile, membership, caps, files, links };
}

module.exports = {
  STARTER_FILE_LIMIT,
  STARTER_LINK_LIMIT,
  PREMIUM_FILE_LIMIT,
  PREMIUM_LINK_LIMIT,
  MIN_APPLICATION_IMAGES,
  MIN_APPLICATION_PDFS,
  portfolioCapsFor,
  assertPortfolioCapacity,
  applicationReadiness,
};
