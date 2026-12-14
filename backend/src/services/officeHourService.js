const { getPool, withTransaction } = require('../database/pool');
const { AppError } = require('../middleware/errorHandler');
const {
  requireNonEmptyString,
  validateDateString,
  validateTimeString,
  validateIntRange,
} = require('../middleware/validate');
const {
  genId,
  formatDateOnly,
  toIsoString,
  buildInPlaceholders,
} = require('../utils/helpers');
const { createNotification } = require('./notificationService');

function mapBookingRow(row, requester) {
  const canSeeMessage =
    requester &&
    (requester.userType === 'admin' ||
      requester.id === row.slot_alumni_id ||
      requester.id === row.user_id);

  return {
    id: row.id,
    userId: row.user_id,
    userName: row.user_name,
    message: canSeeMessage ? row.message : '',
    bookedAt: toIsoString(row.booked_at),
  };
}

function mapSlotRow(row, bookings = []) {
  return {
    id: row.id,
    alumniId: row.alumni_id,
    alumniName: row.alumni_name,
    alumniCourse: row.alumni_course,
    alumniCompany: row.alumni_bio,
    date: formatDateOnly(row.slot_date),
    startTime: row.start_time,
    endTime: row.end_time,
    description: row.description,
    maxBookings: Number(row.max_bookings || 1),
    bookings,
    status: row.status,
    createdAt: toIsoString(row.created_at),
  };
}

async function listOfficeHours(query = {}, requester = null) {
  const pool = getPool();
  const conditions = [];
  const params = [];
  let idx = 1;

  if (query.alumniId) {
    conditions.push(`alumni_id = $${idx++}`);
    params.push(String(query.alumniId).trim());
  }

  const whereSql = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const { rows } = await pool.query(
    `SELECT * FROM office_hours ${whereSql} ORDER BY slot_date ASC, start_time ASC`,
    params
  );

  if (!rows.length) return [];

  const slotIds = rows.map((r) => r.id);
  const placeholders = buildInPlaceholders(slotIds, 1);
  const { rows: bookingRows } = await pool.query(
    `SELECT b.*, oh.alumni_id AS slot_alumni_id
     FROM office_hour_bookings b
     JOIN office_hours oh ON oh.id = b.slot_id
     WHERE b.slot_id IN (${placeholders})
     ORDER BY b.booked_at ASC`,
    slotIds
  );

  const bookingMap = new Map();
  for (const b of bookingRows) {
    if (!bookingMap.has(b.slot_id)) bookingMap.set(b.slot_id, []);
    bookingMap.get(b.slot_id).push(mapBookingRow(b, requester));
  }

  let mapped = rows.map((r) => mapSlotRow(r, bookingMap.get(r.id) || []));
  if (query.available === 'true') {
    const now = new Date();
    mapped = mapped.filter(
      (s) =>
        s.status === 'available' &&
        s.bookings.length < s.maxBookings &&
        new Date(`${s.date}T${s.startTime}`) > now
    );
  }
  return mapped;
}

async function createOfficeHourSlot(user, payload) {
  const date = validateDateString(payload.date, 'date');
  const startTime = validateTimeString(payload.startTime, 'startTime');
  const endTime = validateTimeString(payload.endTime, 'endTime');
  if (startTime >= endTime) {
    throw new AppError(400, 'endTime must be after startTime');
  }

  const description = payload.description
    ? requireNonEmptyString(payload.description, 'description', { min: 1, max: 500 })
    : 'Open for questions and guidance';
  const maxBookings = validateIntRange(payload.maxBookings, 'maxBookings', 1, 50, 1);

  const pool = getPool();
  const id = genId('oh');
  const { rows } = await pool.query(
    `INSERT INTO office_hours (
      id, alumni_id, alumni_name, alumni_course, alumni_bio,
      slot_date, start_time, end_time, description, max_bookings, status
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'available')
    RETURNING *`,
    [
      id,
      user.id,
      user.fullName,
      user.course || '',
      user.bio || '',
      date,
      startTime,
      endTime,
      description,
      maxBookings,
    ]
  );

  return mapSlotRow(rows[0], []);
}

async function bookOfficeHourSlot(slotId, user, payload = {}) {
  const message =
    payload.message !== undefined && payload.message !== null
      ? String(payload.message).trim().slice(0, 500)
      : '';

  return withTransaction(async (client) => {
    const { rows: slotRows } = await client.query(
      'SELECT * FROM office_hours WHERE id = $1 FOR UPDATE',
      [slotId]
    );
    if (slotRows.length === 0) {
      throw new AppError(404, 'Office hour slot not found');
    }
    const slot = slotRows[0];

    if (slot.alumni_id === user.id) {
      throw new AppError(400, 'You cannot book your own office hours slot');
    }
    if (slot.status === 'cancelled') {
      throw new AppError(400, 'This office hour slot has been cancelled');
    }

    const slotDate = formatDateOnly(slot.slot_date);
    const slotEnd = new Date(`${slotDate}T${slot.end_time}`);
    if (!Number.isNaN(slotEnd.getTime()) && slotEnd < new Date()) {
      throw new AppError(400, 'Cannot book a past office hour slot');
    }

    const existingBooking = await client.query(
      'SELECT id FROM office_hour_bookings WHERE slot_id = $1 AND user_id = $2',
      [slotId, user.id]
    );
    if (existingBooking.rows.length > 0) {
      throw new AppError(409, 'You have already booked this slot');
    }

    const countRes = await client.query(
      'SELECT COUNT(*)::int AS cnt FROM office_hour_bookings WHERE slot_id = $1',
      [slotId]
    );
    const currentCount = Number(countRes.rows[0]?.cnt || 0);
    if (currentCount >= slot.max_bookings) {
      throw new AppError(409, 'Slot is full');
    }

    const bookingId = genId('ohb');
    await client.query(
      `INSERT INTO office_hour_bookings (id, slot_id, user_id, user_name, message)
       VALUES ($1, $2, $3, $4, $5)`,
      [bookingId, slotId, user.id, user.fullName, message]
    );

    if (currentCount + 1 >= slot.max_bookings) {
      await client.query("UPDATE office_hours SET status = 'full' WHERE id = $1", [slotId]);
    }

    await createNotification(client, {
      userId: slot.alumni_id,
      title: 'Office Hours Booked',
      message: `${user.fullName} booked your slot on ${slotDate} (${slot.start_time})`,
      type: 'info',
    });

    return { bookingId, slotId };
  });
}

async function deleteOfficeHourSlot(slotId, user) {
  const pool = getPool();
  const { rows } = await pool.query('SELECT id, alumni_id FROM office_hours WHERE id = $1', [
    slotId,
  ]);
  if (rows.length === 0) {
    throw new AppError(404, 'Office hour slot not found');
  }
  if (rows[0].alumni_id !== user.id && user.userType !== 'admin') {
    throw new AppError(403, 'Not authorized to delete this office hour slot');
  }
  await pool.query('DELETE FROM office_hours WHERE id = $1', [slotId]);
}

module.exports = {
  listOfficeHours,
  createOfficeHourSlot,
  bookOfficeHourSlot,
  deleteOfficeHourSlot,
};
