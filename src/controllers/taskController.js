const Task = require("../models/Task");
const mongoose = require("mongoose");

const isValidObjectId = (id) => mongoose.Types.ObjectId.isValid(id);

const getTasks = async (req, res) => {
  try {
    const tasks = await Task.find({ userId: req.user.id, isDeleted: false })
      .sort({ createdAt: -1 });

    res.status(200).json({ success: true, count: tasks.length, data: tasks });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to fetch tasks", error: error.message });
  }
};

const getRecentTasks = async (req, res) => {
  try {
    const tasks = await Task.find({ userId: req.user.id, isDeleted: false })
      .sort({ createdAt: -1 })
      .limit(5);

    res.status(200).json({ success: true, data: tasks });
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
    res.status(201).json({ success: true, message: "Task created successfully", data: savedTask });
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

  const validStatuses = ["not_started", "in_progress", "completed"];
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

    const updates = {
      status,
      updatedAt: Date.now(),
      completed_at: status === "completed" ? Date.now() : null,
    };

    const updatedTask = await Task.findByIdAndUpdate(id, updates, { new: true });

    res.status(200).json({ success: true, message: "Task status updated", data: updatedTask });
  } catch (error) {
    res.status(500).json({ success: false, message: "Status update failed", error: error.message });
  }
};

const resetDailyTasks = async (req, res) => {
  try {
    const result = await Task.updateMany(
      { isDeleted: false, status: { $ne: "completed" } },
      { status: "not_started", updatedAt: Date.now(), completed_at: null }
    );

    res.status(200).json({
      success: true,
      message: `Reset ${result.modifiedCount} tasks to not_started`,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: "Reset failed", error: error.message });
  }
};

module.exports = { getTasks, getRecentTasks, createTask, updateTask, deleteTask, updateTaskStatus, resetDailyTasks };
