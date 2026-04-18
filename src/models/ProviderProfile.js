import mongoose from "mongoose";

const providerProfileSchema = new mongoose.Schema(
  {
    providerUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
    },
    fullName: {
      type: String,
      required: true,
      trim: true,
    },
    age: {
      type: Number,
      required: true,
      min: 18,
      max: 100,
    },
    jobTitle: {
      type: String,
      required: true,
      trim: true,
      enum: ["elektrikci", "tesisatci", "kombi_ustasi", "beyaz_esya"],
    },
    bio: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
    },
    city: {
      type: String,
      required: true,
      trim: true,
    },
    district: {
      type: String,
      required: true,
      trim: true,
    },
    profileImageUrl: {
      type: String,
      default: "",
      trim: true,
    },
    isProfileCompleted: {
      type: Boolean,
      default: true,
    },
    isAvailable: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

const ProviderProfile = mongoose.model("ProviderProfile", providerProfileSchema);

export default ProviderProfile;