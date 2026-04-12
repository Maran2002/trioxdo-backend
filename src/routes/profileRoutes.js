const express = require("express");
const router = express.Router();
const auth = require("../middlewares/auth");
const { getProfile, updateProfile, updatePassword, deleteProfile, submitFeedback } = require("../controllers/profileController");

router.use(auth);

router.get("/", getProfile);
router.put("/", updateProfile);
router.put("/password", updatePassword);
router.delete("/", deleteProfile);
router.post("/feedback", submitFeedback);

module.exports = router;
