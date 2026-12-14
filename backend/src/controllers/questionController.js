const { asyncHandler } = require('../middleware/errorHandler');
const questionService = require('../services/questionService');

const listQuestions = asyncHandler(async (req, res) => {
  const result = await questionService.listQuestions(req.query);
  res.json(result);
});

const getQuestion = asyncHandler(async (req, res) => {
  const question = await questionService.getQuestionById(req.params.id);
  res.json(question);
});

const createQuestion = asyncHandler(async (req, res) => {
  const question = await questionService.createQuestion(req.user, req.body || {});
  res.status(201).json({ message: 'Question posted', question });
});

const addAnswer = asyncHandler(async (req, res) => {
  const answer = await questionService.addAnswer(req.params.id, req.user, req.body || {});
  res.status(201).json(answer);
});

const acceptAnswer = asyncHandler(async (req, res) => {
  await questionService.acceptAnswer(req.params.qid, req.params.aid, req.user);
  res.json({ message: 'Answer accepted' });
});

const deleteQuestion = asyncHandler(async (req, res) => {
  await questionService.deleteQuestion(req.params.id, req.user);
  res.json({ message: 'Question deleted' });
});

module.exports = {
  listQuestions,
  getQuestion,
  createQuestion,
  addAnswer,
  acceptAnswer,
  deleteQuestion,
};
