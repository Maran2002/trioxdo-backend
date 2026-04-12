const User = require("../models/User");
const bcrypt = require("bcryptjs");

const getProfile = async (req, res) => {
  try {
    const user = await User.findOne({ _id: req.user.id, isDeleted: false }).select("-password");

    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    res.status(200).json({ success: true, data: user });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to fetch profile", error: error.message });
  }
};

const updateProfile = async (req, res) => {
  const { fullName, email, userImage } = req.body;

  // Prevent empty updates
  if (!fullName && !email && !userImage) {
    return res.status(400).json({ success: false, message: "Nothing to update" });
  }

  try {
    // Check email uniqueness (if email is being changed)
    if (email) {
      const emailTaken = await User.findOne({
        email: email.toLowerCase(),
        _id: { $ne: req.user.id },
        isDeleted: false,
      });

      if (emailTaken) {
        return res.status(409).json({ success: false, message: "Email already taken by another account" });
      }
    }

    const updates = {
      updatedAt: Date.now(),
      ...(fullName && { fullName: fullName.trim() }),
      ...(email && { email: email.toLowerCase().trim() }),
      ...(userImage && { userImage }),
    };

    const user = await User.findOneAndUpdate(
      { _id: req.user.id, isDeleted: false },
      updates,
      { new: true, runValidators: true }
    ).select("-password");

    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    res.status(200).json({ success: true, message: "Profile updated successfully", data: user });
  } catch (error) {
    res.status(400).json({ success: false, message: "Profile update failed", error: error.message });
  }
};

const updatePassword = async (req, res) => {
  const { currentPassword, newPassword } = req.body;

  if (!currentPassword || !newPassword) {
    return res.status(400).json({ success: false, message: "Current and new password are required" });
  }

  if (newPassword.length < 6) {
    return res.status(400).json({ success: false, message: "New password must be at least 6 characters" });
  }

  try {
    const user = await User.findOne({ _id: req.user.id, isDeleted: false });

    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    const isMatch = await bcrypt.compare(currentPassword, user.password);
    if (!isMatch) {
      return res.status(401).json({ success: false, message: "Current password is incorrect" });
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(newPassword, salt);

    await User.findByIdAndUpdate(req.user.id, {
      password: hashedPassword,
      updatedAt: Date.now(),
    });

    res.status(200).json({ success: true, message: "Password updated successfully" });
  } catch (error) {
    res.status(500).json({ success: false, message: "Password update failed", error: error.message });
  }
};

const Feedback = require("../models/Feedback");

const deleteProfile = async (req, res) => {
  try {
    const user = await User.findByIdAndUpdate(
      req.user.id,
      { isDeleted: true, updatedAt: Date.now() },
      { new: true }
    );

    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    res.status(200).json({ success: true, message: "Account deleted successfully" });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to delete account", error: error.message });
  }
};

const submitFeedback = async (req, res) => {
  const { rating, comment } = req.body;

  if (!rating || rating < 1 || rating > 5) {
    return res.status(400).json({ success: false, message: "Valid rating (1-5) is required" });
  }

  try {
    const feedback = new Feedback({
      userId: req.user.id,
      rating,
      comment,
    });

    await feedback.save();
    res.status(201).json({ success: true, message: "Feedback submitted successfully", data: feedback });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to submit feedback", error: error.message });
  }
};

module.exports = { getProfile, updateProfile, updatePassword, deleteProfile, submitFeedback };
