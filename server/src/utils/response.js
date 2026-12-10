// Consistent response envelope: { success, data, message?, meta? }
const ok = (res, data, { status = 200, message, meta } = {}) =>
  res.status(status).json({ success: true, data, ...(message && { message }), ...(meta && { meta }) });
const created = (res, data, message) => ok(res, data, { status: 201, message });

const paginate = (query) => {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 20));
  return { page, limit, skip: (page - 1) * limit };
};
const pageMeta = ({ page, limit }, total) => ({ page, limit, total, pages: Math.ceil(total / limit) || 1 });

module.exports = { ok, created, paginate, pageMeta };
