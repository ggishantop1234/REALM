function parsePagination(query = {}, defaults = { page: 1, limit: 20, maxLimit: 100 }) {
  const rawPage = Number.parseInt(query.page, 10);
  const rawLimit = Number.parseInt(query.limit, 10);
  const maxLimit = defaults.maxLimit || 100;

  const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : defaults.page || 1;
  const limit =
    Number.isFinite(rawLimit) && rawLimit > 0
      ? Math.min(rawLimit, maxLimit)
      : defaults.limit || 20;

  return {
    page,
    limit,
    offset: (page - 1) * limit,
  };
}

function formatPaginatedResult(data, total, { page, limit }) {
  const numericTotal = Number(total) || 0;
  return {
    data,
    total: numericTotal,
    page,
    limit,
    pages: Math.max(1, Math.ceil(numericTotal / limit)),
  };
}

module.exports = {
  parsePagination,
  formatPaginatedResult,
};
