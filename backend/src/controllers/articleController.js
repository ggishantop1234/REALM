const { asyncHandler } = require('../middleware/errorHandler');
const articleService = require('../services/articleService');

const listArticles = asyncHandler(async (req, res) => {
  const result = await articleService.listArticles(req.query, req.user);
  res.json(result);
});

const getArticle = asyncHandler(async (req, res) => {
  const article = await articleService.getArticleById(req.params.id, req.user);
  res.json(article);
});

const createArticle = asyncHandler(async (req, res) => {
  const article = await articleService.createArticle(req.user, req.body || {});
  res.status(201).json({ message: 'Article published', article });
});

const updateArticle = asyncHandler(async (req, res) => {
  const article = await articleService.updateArticle(req.params.id, req.user, req.body || {});
  res.json({ message: 'Article updated', article });
});

const deleteArticle = asyncHandler(async (req, res) => {
  await articleService.deleteArticle(req.params.id, req.user);
  res.json({ message: 'Article deleted' });
});

const toggleLike = asyncHandler(async (req, res) => {
  const result = await articleService.toggleArticleLike(req.params.id, req.user);
  res.json(result);
});

const addComment = asyncHandler(async (req, res) => {
  const comment = await articleService.addArticleComment(req.params.id, req.user, req.body || {});
  res.status(201).json(comment);
});

module.exports = {
  listArticles,
  getArticle,
  createArticle,
  updateArticle,
  deleteArticle,
  toggleLike,
  addComment,
};
