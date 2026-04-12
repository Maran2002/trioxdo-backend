const mongoose = require("mongoose");

const NotificationSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
    index: true,
  },
  title: {
    type: String,
    required: true,
    trim: true,
  },
  message: {
    type: String,
    required: true,
    trim: true,
  },
  type: {
    type: String,
    enum: ["system", "admin", "update"],
    default: "system",
  },
  is_read: {
    type: Boolean,
    default: false,
  },
  // For shared (admin/update) notifications: tracks per-user read status
  // instead of mutating the shared is_read field.
  readBy: [
    {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
  ],
  action_url: {
    type: String,
    trim: true,
    default: null,
  },
  action_label: {
    type: String,
    trim: true,
    default: null,
  },
  created_at: {
    type: Date,
    default: Date.now,
    index: true,
  },
});

module.exports = mongoose.model("Notification", NotificationSchema);
