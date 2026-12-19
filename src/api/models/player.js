import mongoose from "mongoose";

let playerSchema = new mongoose.Schema({
  // Used in URLs, so no spaces or URL characters
  name: {type: String, required: true, unique: true, lowercase: true, trim: true, match: /^[^\s/?#%\\]{1,8}$/},
  firstName: {type: String, maxlength: 40},
  surname: {type: String, maxlength: 40},
  maxFingers: { type: Number, default: 0 },
  maxCorrect: { type: Number, default: 0 },
  maxIncorrect: { type: Number, default: 0 },
  lastPlayed: Date
});

export default mongoose.model("Player", playerSchema);
