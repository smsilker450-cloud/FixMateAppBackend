import mongoose from "mongoose";

const serviceRequestSchema = new mongoose.Schema({
  customerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },

  category: {
    type: String,
    enum: ["kombi", "musluk", "elektrik", "camasir_makinesi"],
    required: true,
  },

  title: { type: String, required: true, trim: true },
  description: { type: String, required: true },

  // Şimdilik foto yüklemiyoruz; sonra upload ekleriz
  photoUrl: { type: String, default: "" },

  status: {
    type: String,
    enum: ["open", "in_progress", "resolved", "cancelled"],
    default: "open",
  },

  providerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },

  createdAt: { type: Date, default: Date.now },
});

export default mongoose.model("ServiceRequest", serviceRequestSchema);