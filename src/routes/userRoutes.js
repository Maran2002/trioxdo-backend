const express = require("express");
const router = express.Router();
const { getUsers, getUser, createUser, updateUser, deleteUser, loginUser, googleLogin, checkUsername, checkEmail, forgotPassword, verifyResetOtp, resetPassword } = require("../controllers/userController");

// Public routes
router.post("/login", loginUser);
router.post("/google-login", googleLogin);
router.post("/", createUser);
router.get("/check-username", checkUsername);
router.get("/check-email", checkEmail);

router.post("/forgot-password", forgotPassword);
router.post("/verify-reset-otp", verifyResetOtp);
router.post("/reset-password", resetPassword);

// Protected routes (no auth middleware needed for user CRUD at this level)
router.get("/", getUsers);
router.get("/:id", getUser);
router.put("/:id", updateUser);
router.delete("/:id", deleteUser);

module.exports = router;