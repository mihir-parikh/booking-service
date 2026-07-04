import { Router } from 'express';
import { body } from 'express-validator';
import Worker from '../models/Worker.js';
import Booking from '../models/Booking.js';
import { validate } from '../middleware/validate.js';
import { AppError } from '../middleware/errors.js';

const router = Router();

const workerRules = [
  body('name').trim().notEmpty().withMessage('name is required'),
  body('skills').optional().isArray().withMessage('skills must be an array'),
  body('hourlyRate').isFloat({ min: 0 }).withMessage('hourlyRate must be a non-negative number'),
];

router.post('/', validate(workerRules), async (req, res) => {
  const worker = await Worker.create({
    name: req.body.name,
    skills: req.body.skills,
    hourlyRate: req.body.hourlyRate,
  });
  res.status(201).json(worker);
});

router.get('/', async (req, res) => {
  const workers = await Worker.find().sort({ createdAt: -1 });
  res.json(workers);
});

router.get('/:id', async (req, res, next) => {
  const worker = await Worker.findById(req.params.id).catch(() => null);
  if (!worker) return next(new AppError(404, 'Worker not found'));
  res.json(worker);
});

router.get('/:id/availability', async (req, res, next) => {
  const worker = await Worker.findById(req.params.id).catch(() => null);
  if (!worker) return next(new AppError(404, 'Worker not found'));

  const { date } = req.query;
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return next(new AppError(400, 'date query param required (YYYY-MM-DD)'));
  }

  const dayStart = new Date(`${date}T00:00:00.000Z`);
  const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);

  const bookings = await Booking.find({
    workerId: worker._id,
    status: { $in: ['pending', 'confirmed'] },
    startTime: { $lt: dayEnd },
    endTime: { $gt: dayStart },
  }).select('startTime endTime');

  const slots = [];
  for (let t = dayStart.getTime(); t < dayEnd.getTime(); t += 30 * 60 * 1000) {
    const slotStart = new Date(t);
    const slotEnd = new Date(t + 30 * 60 * 1000);
    const occupied = bookings.some((b) => b.startTime < slotEnd && b.endTime > slotStart);
    if (!occupied) slots.push({ startTime: slotStart, endTime: slotEnd });
  }

  res.json({ date, slots });
});

export default router;
