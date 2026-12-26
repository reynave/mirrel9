const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT_DIR = path.join(__dirname, '..', '..');
const ENV_PATH = path.join(ROOT_DIR, '.env');
const ENV_EXAMPLE_PATH = path.join(ROOT_DIR, '.env.example');
const LOCK_PATH = path.join(__dirname, '..', 'installed.lock');

/**
 * Variabel .env yang dikelola oleh wizard installer.
 * Key lain yang sudah ada di file .env tetap dipertahankan.
 */
const MANAGED_KEYS = [
  'PORT',
  'NODE_ENV',
  'DB_HOST',
  'DB_PORT',
  'DB_USER',
  'DB_PASSWORD',
  'DB_NAME',
  'DB_POOL_LIMIT',
  'JWT_SECRET',
  'JWT_EXPIRES_IN',
  'SESSION_SECRET',
  'SESSION_COOKIE_NAME',
  'SESSION_EXPIRES_HOURS',
  'CMS_URL',
];

const DEFAULT_VALUES = {
  PORT: '3000',
  NODE_ENV: 'development',
  DB_HOST: '127.0.0.1',
  DB_PORT: '3306',
  DB_USER: 'root',
  DB_PASSWORD: '',
  DB_NAME: 'cms_mirrel9',
  DB_POOL_LIMIT: '10',
  JWT_EXPIRES_IN: '7d',
  SESSION_COOKIE_NAME: 'mirrel9.sid',
  SESSION_EXPIRES_HOURS: '168', // 7 days, keep aligned with JWT_EXPIRES_IN=7d
  CMS_URL: 'http://localhost:4200', // Angular CMS origin: website login/logout redirects + CORS credentials
};

function parseEnvText(text) {
  const map = {};

  text.split(/\r?\n/).forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      return;
    }

    const separator = trimmed.indexOf('=');
    if (separator < 0) {
      return;
    }

    const key = trimmed.slice(0, separator).trim();
    let value = trimmed.slice(separator + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1);
    }

    map[key] = value;
  });

  return map;
}

function readEnvMap() {
  try {
    return parseEnvText(fs.readFileSync(ENV_PATH, 'utf8'));
  } catch (error) {
    return {};
  }
}

function readExampleMap() {
  try {
    return parseEnvText(fs.readFileSync(ENV_EXAMPLE_PATH, 'utf8'));
  } catch (error) {
    return {};
  }
}

/**
 * Nilai awal form database: .env -> .env.example -> default.
 */
function getDatabaseDefaults() {
  const envMap = readEnvMap();
  const exampleMap = readExampleMap();

  const pick = (key) => {
    if (envMap[key] !== undefined) return envMap[key];
    if (exampleMap[key] !== undefined) return exampleMap[key];
    if (process.env[key] !== undefined) return process.env[key];
    return DEFAULT_VALUES[key] !== undefined ? DEFAULT_VALUES[key] : '';
  };

  return {
    host: pick('DB_HOST'),
    port: pick('DB_PORT'),
    user: pick('DB_USER'),
    password: pick('DB_PASSWORD'),
    database: pick('DB_NAME'),
  };
}

function formatEnvValue(value) {
  const text = String(value === undefined || value === null ? '' : value);

  if (text === '') {
    return '';
  }

  if (/[\s#"']/.test(text)) {
    return `"${text.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  }

  return text;
}

/**
 * Menulis file .env: nilai baru menimpa key yang dikelola,
 * key lain yang sudah ada tetap dipertahankan di bagian bawah.
 *
 * @param {Record<string, string>} values
 * @returns {string} path file yang ditulis
 */
function writeEnvFile(values) {
  const current = readEnvMap();
  const merged = { ...DEFAULT_VALUES, ...current, ...values };
  const lines = [];

  MANAGED_KEYS.forEach((key) => {
    if (merged[key] === undefined) {
      return;
    }

    if (key === 'DB_HOST') {
      lines.push('# Database connection (MySQL / MariaDB) - written by the /install wizard');
    }

    if (key === 'JWT_SECRET') {
      lines.push('# JWT authentication');
    }

    if (key === 'SESSION_SECRET') {
      lines.push('# Website login session (express-session)');
    }

    if (key === 'CMS_URL') {
      lines.push('# Angular CMS origin (website login/logout redirects + CORS credentials)');
    }

    lines.push(`${key}=${formatEnvValue(merged[key])}`);

    if (
      key === 'NODE_ENV' ||
      key === 'DB_POOL_LIMIT' ||
      key === 'JWT_EXPIRES_IN' ||
      key === 'SESSION_EXPIRES_HOURS' ||
      key === 'CMS_URL'
    ) {
      lines.push('');
    }
  });

  const extraKeys = Object.keys(merged).filter((key) => !MANAGED_KEYS.includes(key));
  if (extraKeys.length) {
    lines.push('# Additional variables');
    extraKeys.forEach((key) => lines.push(`${key}=${formatEnvValue(merged[key])}`));
  }

  fs.writeFileSync(ENV_PATH, `${lines.join('\n').replace(/\n{3,}/g, '\n\n')}\n`, 'utf8');
  return ENV_PATH;
}

function generateSecret() {
  return crypto.randomBytes(32).toString('hex');
}

function readLock() {
  try {
    const raw = fs.readFileSync(LOCK_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch (error) {
    return null;
  }
}

function writeLock(payload) {
  fs.writeFileSync(LOCK_PATH, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  return LOCK_PATH;
}

module.exports = {
  ENV_PATH,
  LOCK_PATH,
  MANAGED_KEYS,
  getDatabaseDefaults,
  readEnvMap,
  writeEnvFile,
  generateSecret,
  readLock,
  writeLock,
};
