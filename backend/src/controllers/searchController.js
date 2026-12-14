const { asyncHandler } = require('../middleware/errorHandler');
const searchService = require('../services/searchService');

const search = asyncHandler(async (req, res) => {
  const results = await searchService.globalSearch(req.query.q);
  res.json(results);
});

module.exports = { search };
