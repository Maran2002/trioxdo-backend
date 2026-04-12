const Notification = require("../models/Notification");
const mongoose = require("mongoose");

const isValidObjectId = (id) => mongoose.Types.ObjectId.isValid(id);

// Shared ObjectId for all admin/update notifications
const ADMIN_USER_ID = new mongoose.Types.ObjectId("123456789123456789123456");

/**
 * Determine whether a notification is "shared" (admin/update) or user-owned.
 * Shared notifications use `readBy[]` for per-user read tracking.
 * User-owned notifications use the simple `is_read` boolean.
 */
const isShared = (notification) =>
  notification.userId.equals(ADMIN_USER_ID);

/**
 * Transform a DB notification document into the shape the client expects,
 * injecting a per-user `is_read` for shared notifications.
 */
const toClientDoc = (notification, userId) => {
  const obj = notification.toObject();
  if (isShared(notification)) {
    const uid = userId.toString();
    obj.is_read = (notification.readBy || []).some(
      (id) => id.toString() === uid
    );
  }
  return obj;
};

// ── GET /notifications ────────────────────────────────────────────────────────
const getNotifications = async (req, res) => {
  try {
    const userId = new mongoose.Types.ObjectId(req.user.id);

    const notifications = await Notification.find({
      $or: [{ userId }, { userId: ADMIN_USER_ID }],
    }).sort({ created_at: -1 });

    const mapped = notifications.map((n) => toClientDoc(n, userId));
    const unreadCount = mapped.filter((n) => !n.is_read).length;

    res.status(200).json({
      success: true,
      count: mapped.length,
      unreadCount,
      data: mapped,
    });
  } catch (error) {
    res
      .status(500)
      .json({ success: false, message: "Failed to fetch notifications", error: error.message });
  }
};

// ── PATCH /notifications/:id/read ─────────────────────────────────────────────
const markAsRead = async (req, res) => {
  const { id } = req.params;

  if (!isValidObjectId(id)) {
    return res.status(400).json({ success: false, message: "Invalid notification id" });
  }

  try {
    const userId = new mongoose.Types.ObjectId(req.user.id);
    const notification = await Notification.findById(id);

    if (!notification) {
      return res.status(404).json({ success: false, message: "Notification not found" });
    }

    const shared = isShared(notification);
    const isOwner = notification.userId.equals(userId);

    if (!shared && !isOwner) {
      return res.status(403).json({ success: false, message: "Not authorized" });
    }

    if (shared) {
      // Per-user: add userId to readBy array if not already present
      const alreadyRead = (notification.readBy || []).some((rid) =>
        rid.equals(userId)
      );

      if (alreadyRead) {
        return res.status(200).json({
          success: true,
          message: "Already marked as read",
          data: toClientDoc(notification, userId),
        });
      }

      const updated = await Notification.findByIdAndUpdate(
        id,
        { $addToSet: { readBy: userId } },
        { new: true }
      );

      return res.status(200).json({
        success: true,
        message: "Notification marked as read",
        data: toClientDoc(updated, userId),
      });
    } else {
      // User-owned: use simple is_read boolean
      if (notification.is_read) {
        return res.status(200).json({
          success: true,
          message: "Already marked as read",
          data: toClientDoc(notification, userId),
        });
      }

      const updated = await Notification.findByIdAndUpdate(
        id,
        { is_read: true },
        { new: true }
      );

      return res.status(200).json({
        success: true,
        message: "Notification marked as read",
        data: toClientDoc(updated, userId),
      });
    }
  } catch (error) {
    res
      .status(500)
      .json({ success: false, message: "Failed to mark notification", error: error.message });
  }
};

// ── PATCH /notifications/mark-all-read ───────────────────────────────────────
const markAllRead = async (req, res) => {
  try {
    const userId = new mongoose.Types.ObjectId(req.user.id);

    // 1. Mark all user-owned notifications as is_read = true
    const userResult = await Notification.updateMany(
      { userId, is_read: false },
      { is_read: true }
    );

    // 2. For shared notifications: add userId to readBy for any not yet read by this user
    const sharedResult = await Notification.updateMany(
      {
        userId: ADMIN_USER_ID,
        readBy: { $ne: userId },
      },
      { $addToSet: { readBy: userId } }
    );

    const totalModified = userResult.modifiedCount + sharedResult.modifiedCount;

    res.status(200).json({
      success: true,
      message: `Marked ${totalModified} notifications as read`,
    });
  } catch (error) {
    res
      .status(500)
      .json({ success: false, message: "Failed to mark all notifications", error: error.message });
  }
};

module.exports = { getNotifications, markAsRead, markAllRead };
