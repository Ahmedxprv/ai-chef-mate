const normalizeName = (s = '') => String(s).toLowerCase().trim().replace(/\s+/g, ' ').replace(/[^a-z0-9 \-]/g, '');
const escapeRegex = (s = '') => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const slugify = (s = '') => normalizeName(s).replace(/\s+/g, '-').replace(/-+/g, '-');
const singular = (s) => s.replace(/(ies)$/, 'y').replace(/(oes)$/, 'o').replace(/([^s])s$/, '$1');
const round = (n, d = 2) => Math.round((Number(n) || 0) * 10 ** d) / 10 ** d;
module.exports = { normalizeName, escapeRegex, slugify, singular, round };
