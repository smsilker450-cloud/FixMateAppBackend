import express from "express";
import mongoose from "mongoose";
import cors from "cors";
import dotenv from "dotenv";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import OpenAI from "openai";

import User from "./models/User.js";
import ServiceRequest from "./models/ServiceRequest.js";
import ProviderProfile from "./models/ProviderProfile.js";
import authMiddleware from "./middleware/auth.js";
import Conversation from "./models/Conversation.js";
import Message from "./models/Message.js";
import createKeywordRouter from "./services/keywordService.js";

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

/* =======================
   MongoDB Connection
======================= */
mongoose
  .connect(process.env.MONGO_URL)
  .then(() => console.log("✅ Mongo connected"))
  .catch((err) => console.error("❌ Mongo error:", err.message));

/* =======================
   Health
======================= */
app.get("/health", (req, res) => {
  res.json({ ok: true, message: "FixMate API working" });
});

/* =======================
   AI ROUTES
======================= */
app.use(createKeywordRouter({ openai, authMiddleware }));

/* =======================
   AUTH - REGISTER
======================= */
app.post("/auth/register", async (req, res) => {
  try {
    const { name, email, password, role } = req.body;

    if (!name || !email || !password || !role) {
      return res
        .status(400)
        .json({ error: "name, email, password, role required" });
    }

    if (!["customer", "provider"].includes(role)) {
      return res
        .status(400)
        .json({ error: "role must be customer or provider" });
    }

    const existing = await User.findOne({ email: email.toLowerCase() });
    if (existing) {
      return res.status(409).json({ error: "Email already in use" });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const user = await User.create({
      name,
      email: email.toLowerCase(),
      passwordHash,
      role,
    });

    res.status(201).json(user);
  } catch (err) {
    console.error("REGISTER ERROR:", err);
    res.status(500).json({ error: err.message });
  }
});

/* =======================
   AUTH - LOGIN
======================= */
app.post("/auth/login", async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: "email and password required" });
    }

    const user = await User.findOne({ email: email.toLowerCase() });
    if (!user) {
      return res.status(401).json({ error: "Invalid credentials" });
    }

    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) {
      return res.status(401).json({ error: "Invalid credentials" });
    }

    const token = jwt.sign(
      { userId: user._id.toString(), role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: "7d" }
    );

    res.json({ token, user: user.toJSON() });
  } catch (err) {
    console.error("LOGIN ERROR:", err);
    res.status(500).json({ error: err.message });
  }
});

/* =======================
   USERS (debug)
======================= */
app.get("/users", async (req, res) => {
  try {
    const users = await User.find().sort({ createdAt: -1 });
    res.json(users);
  } catch (err) {
    console.error("USERS ERROR:", err);
    res.status(500).json({ error: err.message });
  }
});

/* =======================
   PROFILE (PROTECTED)
======================= */
app.get("/profile", authMiddleware, async (req, res) => {
  try {
    const user = await User.findById(req.user.userId);

    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    res.json(user);
  } catch (err) {
    console.error("PROFILE ERROR:", err);
    res.status(500).json({ error: err.message });
  }
});

/* =======================
   PROVIDER PROFILE - CREATE OR UPDATE
======================= */
app.post("/provider-profile", authMiddleware, async (req, res) => {
  try {
    if (req.user.role !== "provider") {
      return res
        .status(403)
        .json({ error: "Only providers can create profile" });
    }

    const { fullName, age, jobTitle, bio, city, district, profileImageUrl } =
      req.body;

    if (!fullName || !age || !jobTitle || !bio || !city || !district) {
      return res.status(400).json({
        error: "fullName, age, jobTitle, bio, city, district required",
      });
    }

    let profile = await ProviderProfile.findOne({
      providerUserId: req.user.userId,
    });

    if (profile) {
      profile = await ProviderProfile.findOneAndUpdate(
        { providerUserId: req.user.userId },
        {
          fullName,
          age,
          jobTitle,
          bio,
          city,
          district,
          profileImageUrl: profileImageUrl || "",
          isProfileCompleted: true,
        },
        { new: true, runValidators: true }
      );

      return res.json(profile);
    }

    const newProfile = await ProviderProfile.create({
      providerUserId: req.user.userId,
      fullName,
      age,
      jobTitle,
      bio,
      city,
      district,
      profileImageUrl: profileImageUrl || "",
      isProfileCompleted: true,
      isAvailable: true,
    });

    res.status(201).json(newProfile);
  } catch (err) {
    console.error("PROVIDER PROFILE SAVE ERROR:", err);
    res.status(500).json({ error: err.message });
  }
});

/* =======================
   PROVIDER PROFILE - GET MY PROFILE
======================= */
app.get("/provider-profile/me", authMiddleware, async (req, res) => {
  try {
    if (req.user.role !== "provider") {
      return res
        .status(403)
        .json({ error: "Only providers can view own profile" });
    }

    const profile = await ProviderProfile.findOne({
      providerUserId: req.user.userId,
    }).populate("providerUserId", "name email role createdAt");

    if (!profile) {
      return res.status(404).json({ error: "Profile not found" });
    }

    res.json(profile);
  } catch (err) {
    console.error("GET MY PROVIDER PROFILE ERROR:", err);
    res.status(500).json({ error: err.message });
  }
});

/* =======================
   PROVIDERS LIST
======================= */
app.get("/providers", authMiddleware, async (req, res) => {
  try {
    const providers = await ProviderProfile.find({
      isAvailable: true,
      isProfileCompleted: true,
    })
      .sort({ createdAt: -1 })
      .populate("providerUserId", "name email role createdAt");

    res.json(providers);
  } catch (err) {
    console.error("PROVIDERS LIST ERROR:", err);
    res.status(500).json({ error: err.message });
  }
});

/* =======================
   REQUESTS - CREATE
======================= */
app.post("/requests", authMiddleware, async (req, res) => {
  try {
    if (req.user.role !== "customer") {
      return res
        .status(403)
        .json({ error: "Only customers can create requests" });
    }

    const { category, title, description, photoUrl } = req.body;

    if (!category || !title || !description) {
      return res
        .status(400)
        .json({ error: "category, title, description required" });
    }

    const requestDoc = await ServiceRequest.create({
      customerId: req.user.userId,
      category,
      title,
      description,
      photoUrl: photoUrl || "",
      status: "open",
    });

    res.status(201).json(requestDoc);
  } catch (err) {
    console.error("CREATE REQUEST ERROR:", err);
    res.status(500).json({ error: err.message });
  }
});

/* =======================
   REQUESTS - MY REQUESTS
======================= */
app.get("/requests/my", authMiddleware, async (req, res) => {
  try {
    if (req.user.role !== "customer") {
      return res
        .status(403)
        .json({ error: "Only customers can view my requests" });
    }

    const list = await ServiceRequest.find({
      customerId: req.user.userId,
    }).sort({ createdAt: -1 });

    res.json(list);
  } catch (err) {
    console.error("MY REQUESTS ERROR:", err);
    res.status(500).json({ error: err.message });
  }
});

/* =======================
   REQUESTS - LIST OPEN
======================= */
app.get("/requests/open", authMiddleware, async (req, res) => {
  try {
    if (req.user.role !== "provider") {
      return res
        .status(403)
        .json({ error: "Only providers can view open requests" });
    }

    const list = await ServiceRequest.find({ status: "open" })
      .sort({ createdAt: -1 })
      .populate("customerId", "name email role createdAt");

    res.json(list);
  } catch (err) {
    console.error("OPEN REQUESTS ERROR:", err);
    res.status(500).json({ error: err.message });
  }
});

/* =======================
   REQUESTS - TAKE
======================= */
app.patch("/requests/:id/take", authMiddleware, async (req, res) => {
  try {
    if (req.user.role !== "provider") {
      return res
        .status(403)
        .json({ error: "Only providers can take requests" });
    }

    const updated = await ServiceRequest.findOneAndUpdate(
      { _id: req.params.id, status: "open" },
      { status: "in_progress", providerId: req.user.userId },
      { new: true }
    );

    if (!updated) {
      return res
        .status(404)
        .json({ error: "Request not found or not open" });
    }

    res.json(updated);
  } catch (err) {
    console.error("TAKE REQUEST ERROR:", err);
    res.status(500).json({ error: err.message });
  }
});

/* =======================
   REQUESTS - RESOLVE
======================= */
app.patch("/requests/:id/resolve", authMiddleware, async (req, res) => {
  try {
    if (req.user.role !== "provider") {
      return res
        .status(403)
        .json({ error: "Only providers can resolve requests" });
    }

    const updated = await ServiceRequest.findOneAndUpdate(
      { _id: req.params.id, providerId: req.user.userId },
      { status: "resolved" },
      { new: true }
    );

    if (!updated) {
      return res
        .status(404)
        .json({ error: "Request not found or not yours" });
    }

    res.json(updated);
  } catch (err) {
    console.error("RESOLVE REQUEST ERROR:", err);
    res.status(500).json({ error: err.message });
  }
});

/* =======================
   CREATE OR GET CONVERSATION
======================= */
app.post("/conversations", authMiddleware, async (req, res) => {
  try {
    const { providerId } = req.body;

    if (!providerId) {
      return res.status(400).json({ error: "providerId required" });
    }

    const customerId = req.user.userId;

    let convo = await Conversation.findOne({
      customerId,
      providerId,
    });

    if (!convo) {
      convo = await Conversation.create({
        customerId,
        providerId,
      });
    }

    res.json(convo);
  } catch (err) {
    console.error("CREATE CONVERSATION ERROR:", err);
    res.status(500).json({ error: err.message });
  }
});

/* =======================
   GET MY CONVERSATIONS
======================= */
app.get("/conversations/my", authMiddleware, async (req, res) => {
  try {
    const userId = req.user.userId;

    const conversations = await Conversation.find({
      $or: [{ customerId: userId }, { providerId: userId }],
    })
      .sort({ updatedAt: -1 })
      .populate("customerId", "name")
      .populate("providerId", "name");

    res.json(conversations);
  } catch (err) {
    console.error("GET MY CONVERSATIONS ERROR:", err);
    res.status(500).json({ error: err.message });
  }
});

/* =======================
   GET MESSAGES
======================= */
app.get("/conversations/:id/messages", authMiddleware, async (req, res) => {
  try {
    const messages = await Message.find({
      conversationId: req.params.id,
    }).sort({ createdAt: 1 });

    res.json(messages);
  } catch (err) {
    console.error("GET MESSAGES ERROR:", err);
    res.status(500).json({ error: err.message });
  }
});

/* =======================
   SEND MESSAGE
======================= */
app.post("/conversations/:id/messages", authMiddleware, async (req, res) => {
  try {
    const { text } = req.body;

    if (!text || !text.trim()) {
      return res.status(400).json({ error: "text required" });
    }

    const convo = await Conversation.findById(req.params.id);

    if (!convo) {
      return res.status(404).json({ error: "Conversation not found" });
    }

    const senderId = req.user.userId;

    const receiverId =
      senderId === convo.customerId.toString()
        ? convo.providerId
        : convo.customerId;

    const message = await Message.create({
      conversationId: convo._id,
      senderId,
      receiverId,
      text: text.trim(),
    });

    convo.lastMessage = text.trim();
    convo.lastMessageAt = new Date();
    await convo.save();

    res.status(201).json(message);
  } catch (err) {
    console.error("SEND MESSAGE ERROR:", err);
    res.status(500).json({ error: err.message });
  }
});

/* =======================
   Server Start
======================= */
const PORT = process.env.PORT || 4000;
app.listen(PORT, () => console.log("🚀 Server running on", PORT));