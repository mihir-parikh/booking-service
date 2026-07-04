import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { rateLimit } from 'express-rate-limit';
import { errorHandler } from './middleware/errors.js';
import workersRouter from './routes/workers.js';
import clientsRouter from './routes/clients.js';
import servicesRouter from './routes/services.js';
import bookingsRouter from './routes/bookings.js';

const app = express();

app.use(helmet());
app.use(cors());
app.use(express.json());
app.use(rateLimit({ windowMs: 60_000, max: 100 }));

app.use('/api/workers',  workersRouter);
app.use('/api/clients',  clientsRouter);
app.use('/api/services', servicesRouter);
app.use('/api/bookings', bookingsRouter);

app.use(errorHandler);

export default app;
