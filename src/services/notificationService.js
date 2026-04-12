const Notification = require("../models/Notification");
const Task = require("../models/Task");
const Todo = require("../models/Todo");

/**
 * Generate system notifications for pending tasks and overdue todos.
 * Called after login or on a schedule.
 */
const generateSystemNotifications = async (userId) => {
  try {
    const now = new Date();

    // Pending (not_started) tasks
    const pendingTasks = await Task.find({
      userId,
      status: "not_started",
      isDeleted: false,
    });

    for (const task of pendingTasks) {
      // Avoid duplicates – don't create if recent unread notification exists for same task
      const exists = await Notification.findOne({
        userId,
        title: "Pending Task",
        message: { $regex: task.title, $options: "i" },
        is_read: false,
      });

      if (!exists) {
        await Notification.create({
          userId,
          title: "Pending Task",
          message: `"${task.title}" hasn't been started yet.`,
          type: "system",
          is_read: false,
        });
      }
    }

    // Overdue todos (pending + due_date in the past)
    const overdueTodos = await Todo.find({
      userId,
      status: "pending",
      due_date: { $lt: now, $ne: null },
    });

    for (const todo of overdueTodos) {
      const exists = await Notification.findOne({
        userId,
        title: "Overdue Todo",
        message: { $regex: todo.title, $options: "i" },
        is_read: false,
      });

      if (!exists) {
        await Notification.create({
          userId,
          title: "Overdue Todo",
          message: `"${todo.title}" is past its due date.`,
          type: "system",
          is_read: false,
        });
      }
    }
  } catch (error) {
  }
};

/**
 * Create an admin notification for a specific user.
 */
const sendAdminNotification = async ({ userId, title, message }) => {
  try {
    await Notification.create({ userId, title, message, type: "admin", is_read: false });
  } catch (error) {
  }
};

module.exports = { generateSystemNotifications, sendAdminNotification };
