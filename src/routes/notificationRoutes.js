const express = require("express");
const router = express.Router();
const auth = require("../middlewares/auth");
const { getNotifications, markAsRead, markAllRead } = require("../controllers/notificationController");

router.use(auth);

router.get("/", getNotifications);
router.patch("/mark-all-read", markAllRead);
router.patch("/:id/read", markAsRead);

module.exports = router;
