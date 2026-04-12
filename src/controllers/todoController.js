const Todo = require("../models/Todo");
const mongoose = require("mongoose");

const isValidObjectId = (id) => mongoose.Types.ObjectId.isValid(id);

const getTodos = async (req, res) => {
  try {
    const { archived, all } = req.query;

    const filter = { userId: req.user.id };
    // If 'all=true', skip the isArchived filter so both pending and completed are returned
    if (all !== "true") {
      filter.isArchived = archived === "true" ? true : false;
    }

    const todos = await Todo.find(filter).sort({ createdAt: -1 });

    res.status(200).json({ success: true, count: todos.length, data: todos });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to fetch todos", error: error.message });
  }
};

const getRecentTodos = async (req, res) => {
  try {
    const todos = await Todo.find({ userId: req.user.id, isArchived: false })
      .sort({ createdAt: -1 })
      .limit(5);

    res.status(200).json({ success: true, data: todos });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to fetch recent todos", error: error.message });
  }
};

const createTodo = async (req, res) => {
  const { title, description, due_date } = req.body;

  if (!title || !title.trim()) {
    return res.status(400).json({ success: false, message: "Title is required" });
  }

  try {
    const todo = new Todo({
      userId: req.user.id,
      title: title.trim(),
      description: description ? description.trim() : "",
      due_date: due_date || null,
      status: "pending",
    });

    const savedTodo = await todo.save();
    res.status(201).json({ success: true, message: "Todo created successfully", data: savedTodo });
  } catch (error) {
    res.status(400).json({ success: false, message: "Todo creation failed", error: error.message });
  }
};

const updateTodo = async (req, res) => {
  const { id } = req.params;

  if (!isValidObjectId(id)) {
    return res.status(400).json({ success: false, message: "Invalid todo id" });
  }

  const { title, description, due_date } = req.body;

  if (title !== undefined && !title.trim()) {
    return res.status(400).json({ success: false, message: "Title cannot be empty" });
  }

  try {
    const todo = await Todo.findById(id);

    if (!todo) {
      return res.status(404).json({ success: false, message: "Todo not found" });
    }

    if (todo.userId.toString() !== req.user.id) {
      return res.status(403).json({ success: false, message: "Not authorized to update this todo" });
    }

    const updates = {
      updatedAt: Date.now(),
      ...(title && { title: title.trim() }),
      ...(description !== undefined && { description }),
      ...(due_date !== undefined && { due_date }),
    };

    const updatedTodo = await Todo.findByIdAndUpdate(id, updates, { new: true, runValidators: true });

    res.status(200).json({ success: true, message: "Todo updated successfully", data: updatedTodo });
  } catch (error) {
    res.status(400).json({ success: false, message: "Todo update failed", error: error.message });
  }
};




const deleteTodo = async (req, res) => {
  const { id } = req.params;

  if (!isValidObjectId(id)) {
    return res.status(400).json({ success: false, message: "Invalid todo id" });
  }

  try {
    const todo = await Todo.findById(id);

    if (!todo) {
      return res.status(404).json({ success: false, message: "Todo not found" });
    }

    if (todo.userId.toString() !== req.user.id) {
      return res.status(403).json({ success: false, message: "Not authorized to delete this todo" });
    }

    await Todo.findByIdAndDelete(id);

    res.status(200).json({ success: true, message: "Todo deleted successfully" });
  } catch (error) {
    res.status(500).json({ success: false, message: "Todo deletion failed", error: error.message });
  }
};

const updateTodoStatus = async (req, res) => {
  const { id } = req.params;
  const { status } = req.body;

  if (!isValidObjectId(id)) {
    return res.status(400).json({ success: false, message: "Invalid todo id" });
  }

  const validStatuses = ["pending", "completed", "not_completed"];
  if (!status || !validStatuses.includes(status)) {
    return res.status(400).json({
      success: false,
      message: "Status must be one of: pending, completed, not completed",
    });
  }

  try {
    const todo = await Todo.findById(id);

    if (!todo) {
      return res.status(404).json({ success: false, message: "Todo not found" });
    }

    if (todo.userId.toString() !== req.user.id) {
      return res.status(403).json({ success: false, message: "Not authorized to update this todo" });
    }

    const updates = {
      status,
      updatedAt: Date.now(),
      completed_at: status === "completed" ? Date.now() : null,
      isArchived: status === "completed" ? true : status === "not_completed" ? true : false,
    };

    const updatedTodo = await Todo.findByIdAndUpdate(id, updates, { new: true });

    res.status(200).json({ success: true, message: "Todo status updated", data: updatedTodo });
  } catch (error) {
    res.status(500).json({ success: false, message: "Status update failed", error: error.message });
  }
};

module.exports = { getTodos, getRecentTodos, createTodo, updateTodo, deleteTodo, updateTodoStatus };
