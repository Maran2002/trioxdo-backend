const Notification = require("../models/Notification");
const mongoose = require("mongoose");

const isValidObjectId = (id) => mongoose.Types.ObjectId.isValid(id);

// Shared ObjectId for all admin notifications
const ADMIN_USER_ID = new mongoose.Types.ObjectId("123456789123456789123456");

const getNotifications = async (req, res) => {
  try {
    const notifications = await Notification.find({
      $or: [{ userId: req.user.id }, { userId: ADMIN_USER_ID }],
    }).sort({ created_at: -1 });

    const unreadCount = notifications.filter((n) => !n.is_read).length;

    res.status(200).json({
      success: true,
      count: notifications.length,
      unreadCount,
      data: notifications,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to fetch notifications", error: error.message });
  }
};

const markAsRead = async (req, res) => {
  const { id } = req.params;

  if (!isValidObjectId(id)) {
    return res.status(400).json({ success: false, message: "Invalid notification id" });
  }

  try {
    // For admin notifications, match by _id only (shared userId)
    // For user notifications, also verify ownership
    const notification = await Notification.findById(id);

    if (!notification) {
      return res.status(404).json({ success: false, message: "Notification not found" });
    }

    const isAdmin = notification.userId.equals(ADMIN_USER_ID);
    const isOwner = notification.userId.toString() === req.user.id;

    if (!isAdmin && !isOwner) {
      return res.status(403).json({ success: false, message: "Not authorized" });
    }

    if (notification.is_read) {
      return res.status(200).json({ success: true, message: "Already marked as read", data: notification });
    }

    const updated = await Notification.findByIdAndUpdate(
      id,
      { is_read: true },
      { new: true }
    );

    res.status(200).json({ success: true, message: "Notification marked as read", data: updated });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to mark notification", error: error.message });
  }
};

const markAllRead = async (req, res) => {
  try {
    // Mark both the user's own notifications AND admin notifications as read
    const result = await Notification.updateMany(
      {
        $or: [{ userId: req.user.id }, { userId: ADMIN_USER_ID }],
        is_read: false,
      },
      { is_read: true }
    );

    res.status(200).json({
      success: true,
      message: `Marked ${result.modifiedCount} notifications as read`,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to mark all notifications", error: error.message });
  }
};

module.exports = { getNotifications, markAsRead, markAllRead };
