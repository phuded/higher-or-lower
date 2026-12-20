import mongoose from "mongoose";

let playerSchema = new mongoose.Schema({
  // Used in URLs, so no spaces or URL characters
  name: {type: String, required: true, unique: true, lowercase: true, trim: true, match: /^[^\s/?#%\\]{1,8}$/},
  firstName: {type: String, maxlength: 40},
  surname: {type: String, maxlength: 40},
  maxFingers: { type: Number, default: 0 },
  maxCorrect: { type: Number, default: 0 },
  maxIncorrect: { type: Number, default: 0 },
  // Every drink added up, counted from 20 Dec 2026 (earlier games kept no totals)
  totalDrinks: { type: Number, default: 0 },
  lastPlayed: Date,
  // scrypt hash of the 4-digit PIN; never read unless asked for, never sent
  pinHash: {type: String, select: false},
  // Phones that get "your turn" alerts; never read unless asked for, never sent
  pushSubscriptions: {
    type: [{_id: false, endpoint: String, keys: {p256dh: String, auth: String}, createdAt: Date}],
    default: undefined,
    select: false
  }
});

playerSchema.methods.toJSON = function() {
  const obj = this.toObject();
  delete obj.pinHash;
  delete obj.pushSubscriptions;
  return obj;
};

export default mongoose.model("Player", playerSchema);
