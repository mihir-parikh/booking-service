import { Router } from 'express';
import { body } from 'express-validator';
import Service from '../models/Service.js';
import { validate } from '../middleware/validate.js';
import { AppError } from '../middleware/errors.js';

const router = Router();

const serviceRules = [
  body('name').trim().notEmpty().withMessage('name is required'),
  body('description').optional().trim(),
  body('durationMinutes').isInt({ min: 1 }).withMessage('durationMinutes must be a positive integer'),
  body('basePrice').isFloat({ min: 0 }).withMessage('basePrice must be a non-negative number'),
];

router.post('/', validate(serviceRules), async (req, res) => {
  const service = await Service.create({
    name: req.body.name,
    description: req.body.description,
    durationMinutes: req.body.durationMinutes,
    basePrice: req.body.basePrice,
  });
  res.status(201).json(service);
});

router.get('/', async (req, res) => {
  const services = await Service.find().sort({ name: 1 });
  res.json(services);
});

router.get('/:id', async (req, res, next) => {
  const service = await Service.findById(req.params.id).catch(() => null);
  if (!service) return next(new AppError(404, 'Service not found'));
  res.json(service);
});

export default router;
