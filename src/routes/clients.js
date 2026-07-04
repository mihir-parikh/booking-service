import { Router } from 'express';
import { body } from 'express-validator';
import Client from '../models/Client.js';
import Booking from '../models/Booking.js';
import { validate } from '../middleware/validate.js';
import { AppError } from '../middleware/errors.js';

const router = Router();

const clientRules = [
  body('name').trim().notEmpty().withMessage('name is required'),
  body('email').isEmail().normalizeEmail().withMessage('valid email is required'),
  body('phone').optional().trim(),
];

router.post('/', validate(clientRules), async (req, res, next) => {
  try {
    const client = await Client.create({
      name: req.body.name,
      email: req.body.email,
      phone: req.body.phone,
    });
    res.status(201).json(client);
  } catch (err) {
    if (err.code === 11000) return next(new AppError(409, 'Email already registered'));
    next(err);
  }
});

router.get('/', async (req, res) => {
  const clients = await Client.find().sort({ createdAt: -1 });
  res.json(clients);
});

router.get('/:id', async (req, res, next) => {
  const client = await Client.findById(req.params.id).catch(() => null);
  if (!client) return next(new AppError(404, 'Client not found'));
  res.json(client);
});

router.get('/:id/bookings', async (req, res, next) => {
  const client = await Client.findById(req.params.id).catch(() => null);
  if (!client) return next(new AppError(404, 'Client not found'));

  const bookings = await Booking.find({ clientId: client._id })
    .populate('workerId', 'name')
    .populate('serviceId', 'name durationMinutes')
    .sort({ startTime: -1 });

  res.json(bookings);
});

export default router;
