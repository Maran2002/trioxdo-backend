const mongoose = require("mongoose");

const TaskDailyLogSchema = new mongoose.Schema({
  taskId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Task",
    required: true,
  },
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
    index: true,
  },
  date: {
    type: String, // "YYYY-MM-DD" — string for exact-match queries, avoids timezone edge cases
    required: true,
    index: true,
  },
  status: {
    type: String,
    enum: ["not_started", "in_progress", "completed", "not_completed"],
    default: "not_started",
  },
  updatedAt: {
    type: Date,
    default: Date.now,
  },
});

// One log per task per day — unique compound index
TaskDailyLogSchema.index({ taskId: 1, date: 1 }, { unique: true });

module.exports = mongoose.model("TaskDailyLog", TaskDailyLogSchema);
