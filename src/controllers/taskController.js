const Task = require("../models/Task");
const TaskDailyLog = require("../models/TaskDailyLog");
const mongoose = require("mongoose");

const isValidObjectId = (id) => mongoose.Types.ObjectId.isValid(id);

// Returns today's date as "YYYY-MM-DD" in UTC
const getTodayString = () => new Date().toISOString().slice(0, 10);

const isDateString = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value || "");

const getDateStringFromValue = (value) => {
  if (!value) return null;
  if (typeof value === "string" && isDateString(value)) {
    const date = new Date(`${value}T00:00:00.000Z`);
    return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value
      ? null
      : value;
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 10);
};

const getEndOfDate = (dateString) => new Date(`${dateString}T23:59:59.999Z`);

const getTaskStartDate = (task) => task.taskdate || task.createdAt;

// Returns an array of "YYYY-MM-DD" strings for every day in [startDate, endDate).
// startDate and endDate are Date objects. endDate is exclusive (typically today).
const getDatesInRange = (startDate, endDate) => {
  const dates = [];
  const cursor = new Date(startDate);
  cursor.setUTCHours(0, 0, 0, 0);
  const end = new Date(endDate);
  end.setUTCHours(0, 0, 0, 0);
  while (cursor < end) {
    dates.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return dates;
};

// Bulk-upsert logs for all tasks:
// - today → default status "not_started" (if no log exists)
// - past days since task creation → "not_completed" (if no log exists)
// Uses $setOnInsert so existing logs are NEVER overwritten.
const ensureTodayLogs = async (tasks, userId, today) => {
  if (!tasks.length) return;

  const todayDate = new Date(today + "T00:00:00.000Z");
  const ops = [];

  for (const task of tasks) {
    // Today's log — default not_started
    ops.push({
      updateOne: {
        filter: { taskId: task._id, date: today },
        update: {
          $setOnInsert: {
            taskId: task._id,
            userId,
            date: today,
            status: "not_started",
            updatedAt: new Date(),
          },
        },
        upsert: true,
      },
    });

    // Backfill past days from task creation to yesterday as not_completed.
    // Capped at 30 days back to avoid excessive writes for old tasks.
    const thirtyDaysAgo = new Date(todayDate.getTime() - 30 * 24 * 60 * 60 * 1000);
    const taskStartDate = getTaskStartDate(task);
    const backfillStart = taskStartDate > thirtyDaysAgo ? taskStartDate : thirtyDaysAgo;
    const pastDates = getDatesInRange(backfillStart, todayDate);

    for (const date of pastDates) {
      ops.push({
        updateOne: {
          filter: { taskId: task._id, date },
          update: {
            $setOnInsert: {
              taskId: task._id,
              userId,
              date,
              status: "not_completed",
              updatedAt: new Date(),
            },
          },
          upsert: true,
        },
      });
    }
  }

  // ordered:false — continue even if some upserts hit duplicate key errors
  await TaskDailyLog.bulkWrite(ops, { ordered: false });
};

const ensureLogsForDate = async (tasks, userId, date, today) => {
  if (!tasks.length) return;

  const status = date < today ? "not_completed" : "not_started";
  const ops = tasks.map((task) => ({
    updateOne: {
      filter: { taskId: task._id, date },
      update: {
        $setOnInsert: {
          taskId: task._id,
          userId,
          date,
          status,
          updatedAt: new Date(),
        },
      },
      upsert: true,
    },
  }));

  await TaskDailyLog.bulkWrite(ops, { ordered: false });
};

const getTasks = async (req, res) => {
  try {
    const today = getTodayString();
    const requestedDate = req.query.date ? getDateStringFromValue(req.query.date) : today;

    if (!requestedDate) {
      return res.status(400).json({ success: false, message: "Invalid date. Use YYYY-MM-DD." });
    }

    const userId = req.user.id;
    const endOfRequestedDate = getEndOfDate(requestedDate);

    const tasks = await Task.find({
      userId,
      isDeleted: false,
      $or: [
        { taskdate: { $lte: endOfRequestedDate } },
        { taskdate: { $exists: false }, createdAt: { $lte: endOfRequestedDate } },
      ],
    }).sort({ createdAt: -1 });

    // Lazily create logs for the requested date. Past dates default to missed.
    await ensureLogsForDate(tasks, userId, requestedDate, today);

    // Fetch requested date's logs in a single query
    const taskIds = tasks.map((t) => t._id);
    const logs = await TaskDailyLog.find({ taskId: { $in: taskIds }, date: requestedDate }).lean();

    // Build a map for O(1) lookup
    const logMap = {};
    for (const log of logs) {
      logMap[log.taskId.toString()] = log;
    }

    // Enrich each task with the selected date's daily log.
    const enriched = tasks.map((task) => {
      const plain = task.toObject();
      plain.todayLog = logMap[task._id.toString()] || {
        date: requestedDate,
        status: requestedDate < today ? "not_completed" : "not_started",
      };
      return plain;
    });

    res.status(200).json({ success: true, count: enriched.length, data: enriched });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to fetch tasks", error: error.message });
  }
};

const getRecentTasks = async (req, res) => {
  try {
    const today = getTodayString();
    const userId = req.user.id;

    const tasks = await Task.find({ userId, isDeleted: false })
      .sort({ createdAt: -1 })
      .limit(5);

    await ensureTodayLogs(tasks, userId, today);

    const taskIds = tasks.map((t) => t._id);
    const logs = await TaskDailyLog.find({ taskId: { $in: taskIds }, date: today }).lean();

    const logMap = {};
    for (const log of logs) logMap[log.taskId.toString()] = log;

    const enriched = tasks.map((task) => {
      const plain = task.toObject();
      plain.todayLog = logMap[task._id.toString()] || { date: today, status: "not_started" };
      return plain;
    });

    res.status(200).json({ success: true, data: enriched });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to fetch recent tasks", error: error.message });
  }
};

const createTask = async (req, res) => {
  const { title, description, taskdate } = req.body;

  if (!title || !title.trim()) {
    return res.status(400).json({ success: false, message: "Title is required" });
  }

  try {
    const task = new Task({
      userId: req.user.id,
      title: title.trim(),
      description: description ? description.trim() : "",
      taskdate: taskdate || Date.now(),
      status: "not_started",
    });

    const savedTask = await task.save();
    const today = getTodayString();
    const logDate = getDateStringFromValue(taskdate) || today;

    // Create the selected day's log immediately so the task appears in daily view.
    const dailyLog = await TaskDailyLog.create({
      taskId: savedTask._id,
      userId: req.user.id,
      date: logDate,
      status: "not_started",
    });

    const responseTask = savedTask.toObject();
    responseTask.todayLog = dailyLog.toObject();

    res.status(201).json({ success: true, message: "Task created successfully", data: responseTask });
  } catch (error) {
    res.status(400).json({ success: false, message: "Task creation failed", error: error.message });
  }
};

const updateTask = async (req, res) => {
  const { id } = req.params;

  if (!isValidObjectId(id)) {
    return res.status(400).json({ success: false, message: "Invalid task id" });
  }

  const { title, description, taskdate } = req.body;

  if (title !== undefined && !title.trim()) {
    return res.status(400).json({ success: false, message: "Title cannot be empty" });
  }

  try {
    const task = await Task.findOne({ _id: id, isDeleted: false });

    if (!task) {
      return res.status(404).json({ success: false, message: "Task not found" });
    }

    if (task.userId.toString() !== req.user.id) {
      return res.status(403).json({ success: false, message: "Not authorized to update this task" });
    }

    const updates = {
      updatedAt: Date.now(),
      ...(title && { title: title.trim() }),
      ...(description !== undefined && { description }),
      ...(taskdate && { taskdate }),
    };

    const updatedTask = await Task.findByIdAndUpdate(id, updates, { new: true, runValidators: true });

    res.status(200).json({ success: true, message: "Task updated successfully", data: updatedTask });
  } catch (error) {
    res.status(400).json({ success: false, message: "Task update failed", error: error.message });
  }
};

const deleteTask = async (req, res) => {
  const { id } = req.params;

  if (!isValidObjectId(id)) {
    return res.status(400).json({ success: false, message: "Invalid task id" });
  }

  try {
    const task = await Task.findOne({ _id: id, isDeleted: false });

    if (!task) {
      return res.status(404).json({ success: false, message: "Task not found" });
    }

    if (task.userId.toString() !== req.user.id) {
      return res.status(403).json({ success: false, message: "Not authorized to delete this task" });
    }

    await Task.findByIdAndUpdate(id, { isDeleted: true, updatedAt: Date.now() });

    res.status(200).json({ success: true, message: "Task deleted successfully" });
  } catch (error) {
    res.status(500).json({ success: false, message: "Task deletion failed", error: error.message });
  }
};

const updateTaskStatus = async (req, res) => {
  const { id } = req.params;
  const { status } = req.body;

  if (!isValidObjectId(id)) {
    return res.status(400).json({ success: false, message: "Invalid task id" });
  }

  // not_completed is valid for daily logs (means user explicitly skipped for the day)
  const validStatuses = ["not_started", "in_progress", "completed", "not_completed"];
  if (!status || !validStatuses.includes(status)) {
    return res.status(400).json({
      success: false,
      message: `Status must be one of: ${validStatuses.join(", ")}`,
    });
  }

  try {
    const task = await Task.findOne({ _id: id, isDeleted: false });

    if (!task) {
      return res.status(404).json({ success: false, message: "Task not found" });
    }

    if (task.userId.toString() !== req.user.id) {
      return res.status(403).json({ success: false, message: "Not authorized to update this task" });
    }

    const today = getTodayString();
    const logDate = req.body.date ? getDateStringFromValue(req.body.date) : today;

    if (!logDate) {
      return res.status(400).json({ success: false, message: "Invalid date. Use YYYY-MM-DD." });
    }

    // 1. Upsert selected day's daily log with the new status
    const dailyLog = await TaskDailyLog.findOneAndUpdate(
      { taskId: id, date: logDate },
      { $set: { status, updatedAt: new Date() } },
      { upsert: true, new: true }
    );

    let updatedTask = task;

    if (logDate === today) {
      // 2. Keep Task.status in sync for backward compatibility.
      //    not_completed maps to not_started (Task schema doesn't have not_completed).
      const taskStatusToWrite = status === "not_completed" ? "not_started" : status;
      updatedTask = await Task.findByIdAndUpdate(
        id,
        {
          status: taskStatusToWrite,
          updatedAt: Date.now(),
          completed_at: status === "completed" ? Date.now() : null,
        },
        { new: true }
      );
    }

    const responseTask = updatedTask.toObject();
    responseTask.todayLog = dailyLog.toObject();

    res.status(200).json({ success: true, message: "Task status updated", data: responseTask });
  } catch (error) {
    res.status(500).json({ success: false, message: "Status update failed", error: error.message });
  }
};

module.exports = { getTasks, getRecentTasks, createTask, updateTask, deleteTask, updateTaskStatus };
