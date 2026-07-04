import mongoose from 'mongoose';

const workerSchema = new mongoose.Schema({
  name:       { type: String, required: true, trim: true },
  skills:     [{ type: String, trim: true }],
  hourlyRate: { type: Number, required: true, min: 0 },
  createdAt:  { type: Date, default: Date.now },
});

export default mongoose.model('Worker', workerSchema);
