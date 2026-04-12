const Task = require("../models/Task");
const Todo = require("../models/Todo");

const getAnalytics = async (req, res) => {
  try {
    const userId = req.user.id;
    const now = new Date();

    // Tasks aggregation
    const [taskStats] = await Task.aggregate([
      { $match: { userId: { $eq: require("mongoose").Types.ObjectId.createFromHexString(userId) }, isDeleted: false } },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          completed: { $sum: { $cond: [{ $eq: ["$status", "completed"] }, 1, 0] } },
          in_progress: { $sum: { $cond: [{ $eq: ["$status", "in_progress"] }, 1, 0] } },
          not_started: { $sum: { $cond: [{ $eq: ["$status", "not_started"] }, 1, 0] } },
        },
      },
    ]);

    // Todos aggregation
    const [todoStats] = await Todo.aggregate([
      { $match: { userId: { $eq: require("mongoose").Types.ObjectId.createFromHexString(userId) } } },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          completed: { $sum: { $cond: [{ $eq: ["$status", "completed"] }, 1, 0] } },
          pending: { $sum: { $cond: [{ $eq: ["$status", "pending"] }, 1, 0] } },
          not_completed: { $sum: { $cond: [{ $eq: ["$status", "not_completed"] }, 1, 0] } },
          overdue: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ["$status", "pending"] },
                    { $lt: ["$due_date", now] },
                    { $ne: ["$due_date", null] },
                  ],
                },
                1,
                0,
              ],
            },
          },
        },
      },
    ]);

    // Weekly trend – tasks completed in last 7 days grouped by day
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const weeklyTrend = await Task.aggregate([
      {
        $match: {
          userId: { $eq: require("mongoose").Types.ObjectId.createFromHexString(userId) },
          status: "completed",
          completed_at: { $gte: sevenDaysAgo },
          isDeleted: false,
        },
      },
      {
        $group: {
          _id: { $dateToString: { format: "%Y-%m-%d", date: "$completed_at" } },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]);

    const tasks = taskStats || { total: 0, completed: 0, in_progress: 0, not_started: 0 };
    const todos = todoStats || { total: 0, completed: 0, pending: 0, not_completed: 0, overdue: 0 };

    const taskCompletionPct = tasks.total > 0 ? Math.round((tasks.completed / tasks.total) * 100) : 0;
    const todoCompletionPct = todos.total > 0 ? Math.round((todos.completed / todos.total) * 100) : 0;

    res.status(200).json({
      success: true,
      data: {
        tasks: {
          total: tasks.total,
          completed: tasks.completed,
          in_progress: tasks.in_progress,
          not_started: tasks.not_started,
          completionPercentage: taskCompletionPct,
        },
        todos: {
          total: todos.total,
          completed: todos.completed,
          pending: todos.pending,
          not_completed: todos.not_completed,
          overdue: todos.overdue,
          completionPercentage: todoCompletionPct,
        },
        weeklyTrend,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to fetch analytics", error: error.message });
  }
};

module.exports = { getAnalytics };
