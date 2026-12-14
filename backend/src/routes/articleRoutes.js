const express = require('express');
const articleController = require('../controllers/articleController');
const { authenticate, optionalAuth, requireAlumniOrAdmin } = require('../middleware/auth');

const router = express.Router();

router.get('/', optionalAuth, articleController.listArticles);
router.get('/:id', optionalAuth, articleController.getArticle);
router.post('/', authenticate, requireAlumniOrAdmin, articleController.createArticle);
router.put('/:id', authenticate, articleController.updateArticle);
router.delete('/:id', authenticate, articleController.deleteArticle);
router.post('/:id/like', authenticate, articleController.toggleLike);
router.post('/:id/comment', authenticate, articleController.addComment);

module.exports = router;
