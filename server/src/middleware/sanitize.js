// Strips keys that could be used for NoSQL operator injection ($gt, $where, a.b).
function clean(obj, depth = 0) {
  if (depth > 10 || obj === null || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map((v) => clean(v, depth + 1));
  for (const key of Object.keys(obj)) {
    if (key.startsWith('$') || key.includes('.')) delete obj[key];
    else obj[key] = clean(obj[key], depth + 1);
  }
  return obj;
}

module.exports = function sanitize(req, res, next) {
  if (req.body) clean(req.body);
  if (req.params) clean(req.params);
  if (req.query) clean(req.query); // mutates the underlying object; safe in Express 5
  next();
};
