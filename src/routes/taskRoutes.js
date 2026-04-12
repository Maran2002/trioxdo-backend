const express = require("express");
const router = express.Router();
const auth = require("../middlewares/auth");
const {
  getTasks,
  getRecentTasks,
  createTask,
  updateTask,
  deleteTask,
  updateTaskStatus,
  resetDailyTasks,
} = require("../controllers/taskController");

// All task routes require authentication
router.use(auth);

router.get("/", getTasks);
router.get("/recent", getRecentTasks);
router.post("/", createTask);
router.put("/:id", updateTask);
router.delete("/:id", deleteTask);
router.patch("/:id/status", updateTaskStatus);
router.post("/reset-daily", resetDailyTasks);

module.exports = router;
