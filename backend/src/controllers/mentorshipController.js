const { asyncHandler } = require('../middleware/errorHandler');
const mentorshipService = require('../services/mentorshipService');

const listAlumni = asyncHandler(async (req, res) => {
  const result = await mentorshipService.listVerifiedAlumni(req.query);
  res.json(result);
});

const createRequest = asyncHandler(async (req, res) => {
  const request = await mentorshipService.createMentorshipRequest(req.user, req.body || {});
  res.status(201).json({ message: 'Mentorship request sent', request });
});

const listRequests = asyncHandler(async (req, res) => {
  const requests = await mentorshipService.listMentorshipRequests(req.user);
  res.json(requests);
});

const updateStatus = asyncHandler(async (req, res) => {
  const request = await mentorshipService.updateMentorshipStatus(
    req.params.id,
    req.user,
    req.body || {}
  );
  res.json({ message: 'Mentorship request updated', request });
});

module.exports = {
  listAlumni,
  createRequest,
  listRequests,
  updateStatus,
};
