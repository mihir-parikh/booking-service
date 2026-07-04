import { Router } from 'express';
import { body } from 'express-validator';
import mongoose from 'mongoose';
import Worker from '../models/Worker.js';
import Client from '../models/Client.js';
import Service from '../models/Service.js';
import Booking from '../models/Booking.js';
import { validate } from '../middleware/validate.js';
import { AppError } from '../middleware/errors.js';
import { calculatePrice } from '../services/pricing.js';
import { findConflict } from '../services/conflicts.js';
import { broadcast } from '../services/ws.js';
import { getWorkerLock } from '../services/workerLock.js';

const router = Router();

const VALID_TRANSITIONS = {
  pending:   ['confirmed', 'cancelled'],
  confirmed: ['cancelled'],
  cancelled: [],
};

const bookingRules = [
  body('workerId').isMongoId().withMessage('valid workerId required'),
  body('serviceId').isMongoId().withMessage('valid serviceId required'),
  body('clientId').isMongoId().withMessage('valid clientId required'),
  body('startTime').isISO8601().withMessage('startTime must be a valid ISO8601 datetime'),
];

router.post('/', validate(bookingRules), async (req, res, next) => {
  const { workerId, serviceId, clientId, startTime } = req.body;

  const [worker, service, client] = await Promise.all([
    Worker.findById(workerId).catch(() => null),
    Service.findById(serviceId).catch(() => null),
    Client.findById(clientId).catch(() => null),
  ]);

  if (!worker) return next(new AppError(404, 'Worker not found'));
  if (!service) return next(new AppError(404, 'Service not found'));
  if (!client) return next(new AppError(404, 'Client not found'));

  const start = new Date(startTime);
  const end = new Date(start.getTime() + service.durationMinutes * 60 * 1000);

  const release = await getWorkerLock(workerId).acquire();
  let booking;
  try {
    const conflict = await findConflict(workerId, start, end);
    if (conflict) {
      return next(new AppError(409, 'Worker has a conflicting booking', [conflict._id.toString()]));
    }

    const priceBreakdown = calculatePrice(service, worker, start);
    booking = await Booking.create({ workerId, serviceId, clientId, startTime: start, endTime: end, price: priceBreakdown.total, priceBreakdown });
  } catch (err) {
    return next(err);
  } finally {
    release();
  }

  broadcast('booking:created', booking);
  res.status(201).json(booking);
});

router.get('/', async (req, res) => {
  const filter = {};
  if (req.query.workerId) filter.workerId = req.query.workerId;
  if (req.query.clientId) filter.clientId = req.query.clientId;
  if (req.query.status)   filter.status = req.query.status;
  if (req.query.date) {
    const dayStart = new Date(`${req.query.date}T00:00:00.000Z`);
    const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);
    filter.startTime = { $gte: dayStart, $lt: dayEnd };
  }

  const bookings = await Booking.find(filter)
    .populate('workerId', 'name')
    .populate('serviceId', 'name durationMinutes')
    .populate('clientId', 'name email')
    .sort({ startTime: 1 });

  res.json(bookings);
});

router.get('/:id', async (req, res, next) => {
  const booking = await Booking.findById(req.params.id)
    .populate('workerId', 'name')
    .populate('serviceId', 'name durationMinutes')
    .populate('clientId', 'name email')
    .catch(() => null);
  if (!booking) return next(new AppError(404, 'Booking not found'));
  res.json(booking);
});

router.patch('/:id/status', validate([
  body('status').isIn(['confirmed', 'cancelled']).withMessage('status must be confirmed or cancelled'),
]), async (req, res, next) => {
  const booking = await Booking.findById(req.params.id).catch(() => null);
  if (!booking) return next(new AppError(404, 'Booking not found'));

  const allowed = VALID_TRANSITIONS[booking.status] || [];
  if (!allowed.includes(req.body.status)) {
    return next(new AppError(400, `Cannot transition from '${booking.status}' to '${req.body.status}'`));
  }

  booking.status = req.body.status;
  await booking.save();

  broadcast('booking:updated', booking);
  res.json(booking);
});

export default router;
