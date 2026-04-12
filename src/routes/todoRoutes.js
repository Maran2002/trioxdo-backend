const express = require("express");
const router = express.Router();
const auth = require("../middlewares/auth");
const {
  getTodos,
  getRecentTodos,
  createTodo,
  updateTodo,
  deleteTodo,
  updateTodoStatus,
} = require("../controllers/todoController");

router.use(auth);

router.get("/", getTodos);
router.get("/recent", getRecentTodos);
router.post("/", createTodo);
router.put("/:id", updateTodo);
router.delete("/:id", deleteTodo);
router.patch("/:id/status", updateTodoStatus);

module.exports = router;
