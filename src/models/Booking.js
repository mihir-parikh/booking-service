import mongoose from 'mongoose';

const priceBreakdownSchema = new mongoose.Schema({
  basePrice:    Number,
  laborCost:    Number,
  surchargeRate: Number,
  total:        Number,
}, { _id: false });

const bookingSchema = new mongoose.Schema({
  workerId:      { type: mongoose.Schema.Types.ObjectId, ref: 'Worker',  required: true },
  serviceId:     { type: mongoose.Schema.Types.ObjectId, ref: 'Service', required: true },
  clientId:      { type: mongoose.Schema.Types.ObjectId, ref: 'Client',  required: true },
  startTime:     { type: Date, required: true },
  endTime:       { type: Date, required: true },
  status:        { type: String, enum: ['pending', 'confirmed', 'cancelled'], default: 'pending' },
  price:         { type: Number, required: true },
  priceBreakdown: priceBreakdownSchema,
  createdAt:     { type: Date, default: Date.now },
});

bookingSchema.index({ workerId: 1, startTime: 1 });
bookingSchema.index({ workerId: 1, status: 1 });
bookingSchema.index({ clientId: 1 });

export default mongoose.model('Booking', bookingSchema);
