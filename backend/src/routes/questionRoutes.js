const express = require('express');
const questionController = require('../controllers/questionController');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

router.get('/', questionController.listQuestions);
router.get('/:id', questionController.getQuestion);
router.post('/', authenticate, questionController.createQuestion);
router.post('/:id/answer', authenticate, questionController.addAnswer);
router.patch('/:qid/answers/:aid/accept', authenticate, questionController.acceptAnswer);
router.delete('/:id', authenticate, questionController.deleteQuestion);

module.exports = router;
