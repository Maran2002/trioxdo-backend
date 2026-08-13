const Task = require("../models/Task");
const TaskDailyLog = require("../models/TaskDailyLog");
const Todo = require("../models/Todo");
const mongoose = require("mongoose");

const getAnalytics = async (req, res) => {
  try {
    const userId = req.user.id;
    const userObjectId = mongoose.Types.ObjectId.createFromHexString(userId);
    const now = new Date();
    const today = now.toISOString().slice(0, 10);

    // ── 1. Total task count (all-time inventory) ──────────────────────────────
    const totalTasks = await Task.countDocuments({ userId, isDeleted: false });

    // ── 2. Today's daily log stats ────────────────────────────────────────────
    const [todayStats] = await TaskDailyLog.aggregate([
      {
        $match: {
          userId: userObjectId,
          date: today,
        },
      },
      {
        $group: {
          _id: null,
          completed: { $sum: { $cond: [{ $eq: ["$status", "completed"] }, 1, 0] } },
          in_progress: { $sum: { $cond: [{ $eq: ["$status", "in_progress"] }, 1, 0] } },
          not_started: { $sum: { $cond: [{ $eq: ["$status", "not_started"] }, 1, 0] } },
          not_completed: { $sum: { $cond: [{ $eq: ["$status", "not_completed"] }, 1, 0] } },
        },
      },
    ]);

    // Tasks with no log today are implicitly not_started
    const loggedToday = todayStats
      ? todayStats.completed + todayStats.in_progress + todayStats.not_started + todayStats.not_completed
      : 0;
    const unloggedCount = Math.max(0, totalTasks - loggedToday);

    const taskStats = {
      total: totalTasks,
      completed: todayStats?.completed || 0,
      in_progress: todayStats?.in_progress || 0,
      not_started: (todayStats?.not_started || 0) + unloggedCount,
      not_completed: todayStats?.not_completed || 0,
    };
    taskStats.completionPercentage =
      taskStats.total > 0 ? Math.round((taskStats.completed / taskStats.total) * 100) : 0;

    // ── 3. Todos aggregation (unchanged) ──────────────────────────────────────
    const [todoStats] = await Todo.aggregate([
      { $match: { userId: userObjectId } },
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

    // ── 4. Weekly trend — from TaskDailyLog (last 7 days, all statuses) ────────
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const sevenDaysAgoString = sevenDaysAgo.toISOString().slice(0, 10);

    // YYYY-MM-DD strings are lexicographically ordered — $gte/$lte works correctly
    // Now that past-day logs are backfilled, we get accurate not_completed counts too.
    const weeklyTrend = await TaskDailyLog.aggregate([
      {
        $match: {
          userId: userObjectId,
          date: { $gte: sevenDaysAgoString, $lte: today },
        },
      },
      {
        $group: {
          _id: "$date",
          count: { $sum: { $cond: [{ $eq: ["$status", "completed"] }, 1, 0] } },
          in_progress: { $sum: { $cond: [{ $eq: ["$status", "in_progress"] }, 1, 0] } },
          not_started: { $sum: { $cond: [{ $eq: ["$status", "not_started"] }, 1, 0] } },
        },
      },
      { $sort: { _id: 1 } },
    ]);

    const todos = todoStats || { total: 0, completed: 0, pending: 0, not_completed: 0, overdue: 0 };
    todos.completionPercentage =
      todos.total > 0 ? Math.round((todos.completed / todos.total) * 100) : 0;

    res.status(200).json({
      success: true,
      data: {
        tasks: taskStats,
        todos,
        weeklyTrend,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to fetch analytics", error: error.message });
  }
};

module.exports = { getAnalytics };
