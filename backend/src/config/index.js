require('dotenv').config({ path: require('path').join(__dirname, '../../.env') });
require('dotenv').config(); // fallback for process cwd

function stripSlash(value) {
  return String(value || '').replace(/\/$/, '');
}

function isLocalhostUrl(value) {
  try {
    const host = new URL(value).hostname.toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || host === '::1';
  } catch {
    return !value;
  }
}

const PUBLIC_APP_URL = 'https://bookdhaus.com';
const rawAppUrl = stripSlash(process.env.APP_URL);
const onRender = Boolean(process.env.RENDER || process.env.RENDER_EXTERNAL_URL);
const appUrl = (!rawAppUrl || isLocalhostUrl(rawAppUrl)) && (process.env.NODE_ENV === 'production' || onRender)
  ? PUBLIC_APP_URL
  : (rawAppUrl || 'http://localhost:4200');
const rawEmailAppUrl = stripSlash(process.env.EMAIL_APP_URL || process.env.APP_URL);
const emailAppUrl = (!rawEmailAppUrl || isLocalhostUrl(rawEmailAppUrl))
  ? PUBLIC_APP_URL
  : rawEmailAppUrl;

module.exports = {
  env: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '3000', 10),
  db: {
    connectionString: process.env.DATABASE_URL || '',
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432', 10),
    database: process.env.DB_NAME || 'bookd_haus',
    user: process.env.DB_USER || 'bookd',
    password: process.env.DB_PASSWORD || 'bookd_secret',
  },
  jwt: {
    secret: process.env.JWT_SECRET || 'dev-secret',
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
    refreshSecret: process.env.JWT_REFRESH_SECRET || 'dev-refresh',
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '30d',
  },
  upload: {
    dir: process.env.UPLOAD_DIR || 'uploads',
    maxFileSizeMb: parseInt(process.env.MAX_FILE_SIZE_MB || '40', 10),
  },
  corsOrigin: (process.env.CORS_ORIGIN || 'http://localhost:4200')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  admin: {
    email: process.env.ADMIN_EMAIL || 'admin@bookd.com',
    password: process.env.ADMIN_PASSWORD || 'bookdadmin',
  },
  /**
   * Billing switch. Payments are OFF for now: every creator signs up for free,
   * gets the Premium plan, and goes live once an admin approves the profile.
   * To bring payments back, set PAYMENTS_ENABLED=true on the server AND set
   * PAYMENTS_ENABLED = true in frontend/src/app/core/utils/billing.ts.
   * All the Whish Pay / subscription code is kept untouched behind this flag.
   */
  payments: {
    enabled: String(process.env.PAYMENTS_ENABLED || '').trim().toLowerCase() === 'true',
  },
  appUrl,
  emailAppUrl,
  apiPublicUrl: stripSlash(
    process.env.API_PUBLIC_URL
    || process.env.RENDER_EXTERNAL_URL
    || ''
  ),
  whish: {
    channel: String(process.env.WHISH_CHANNEL || '').trim(),
    secret: String(process.env.WHISH_SECRET || '').trim(),
    websiteUrl: String(process.env.WHISH_WEBSITE_URL || '').trim(),
    userAgent: process.env.WHISH_USER_AGENT
      || "BookdHaus/1.0 (https://bookdhaus.com; info@bookdhaus.com)",
  },
  mail: {
    host: process.env.SMTP_HOST || 'smtp.office365.com',
    port: parseInt(process.env.SMTP_PORT || '587', 10),
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.SMTP_FROM || process.env.SMTP_USER || 'info@bookdhaus.com',
    notifyTo: process.env.NOTIFY_EMAIL || 'info@bookdhaus.com',
  },
};
