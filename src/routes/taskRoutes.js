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
} = require("../controllers/taskController");

// All task routes require authentication
router.use(auth);

router.get("/", getTasks);
router.get("/recent", getRecentTasks);
router.post("/", createTask);
router.put("/:id", updateTask);
router.delete("/:id", deleteTask);
router.patch("/:id/status", updateTaskStatus);

module.exports = router;
