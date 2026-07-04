import mongoose from 'mongoose';

const serviceSchema = new mongoose.Schema({
  name:            { type: String, required: true, trim: true },
  description:     { type: String, trim: true },
  durationMinutes: { type: Number, required: true, min: 1 },
  basePrice:       { type: Number, required: true, min: 0 },
});

export default mongoose.model('Service', serviceSchema);
