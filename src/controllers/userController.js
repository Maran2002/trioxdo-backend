const User = require("../models/User");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { sendResetPasswordEmail } = require("../services/emailService");
const { OAuth2Client } = require("google-auth-library");

const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

const isValidObjectId = (id) => mongoose.Types.ObjectId.isValid(id);

const generateToken = (user) => {
  return jwt.sign(
    { id: user._id, email: user.email },
    process.env.JWT_SECRET
  );
};

const getUsers = async (req, res) => {
  try {
    const users = await User.find({ isDeleted: false })
      .select("-password")
      .sort({ createdAt: -1 });

    res.status(200).json({ success: true, count: users.length, data: users });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to fetch users", error: error.message });
  }
};

const getUser = async (req, res) => {
  const { id } = req.params;

  if (!isValidObjectId(id)) {
    return res.status(400).json({ success: false, message: "Invalid user id" });
  }

  try {
    const user = await User.findOne({ _id: id, isDeleted: false }).select("-password");

    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    res.status(200).json({ success: true, data: user });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to fetch user", error: error.message });
  }
};

const generateUserId = async () => {
  // Find the user with the highest numeric suffix in userId
  const lastUser = await User.findOne({ userId: /^TRIOX\d+$/ })
    .sort({ userId: -1 })
    .select("userId");

  let nextNumber = 1;
  if (lastUser) {
    const match = lastUser.userId.match(/^TRIOX(\d+)$/);
    if (match) nextNumber = parseInt(match[1], 10) + 1;
  }

  // Pad to at least 4 digits (e.g. TRIOX0001, TRIOX0010, TRIOX1000)
  return `TRIOX${String(nextNumber).padStart(4, "0")}`;
};

const createUser = async (req, res) => {
  const { fullName, userName, email, password, userImage } = req.body;
  // Cast to Number immediately — schema stores mobileNumber as Number
  const mobileNumber = Number(req.body.mobileNumber);

  if (!fullName || !userName || !email || !password || !mobileNumber) {
    return res.status(400).json({ success: false, message: "Missing required fields" });
  }

  try {
    const existingUser = await User.findOne({
      $or: [{ email }, { userName }, { mobileNumber }],
    });

    if (existingUser) {
      if (existingUser.email === email.toLowerCase()) {
        return res.status(409).json({ success: false, message: "Email is already in use" });
      }
      if (existingUser.userName === userName) {
        return res.status(409).json({ success: false, message: "Username is already taken" });
      }
      if (existingUser.mobileNumber === mobileNumber) {
        return res.status(409).json({ success: false, message: "Mobile number is already in use" });
      }
    }

    // Generate unique userId in TRIOX0001 format
    const userId = await generateUserId();

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    const user = new User({
      fullName: fullName.trim(),
      userName: userName.trim(),
      userId,
      email: email.toLowerCase(),
      mobileNumber,
      password: hashedPassword,
      userImage,
    });

    const savedUser = await user.save();
    const responseUser = savedUser.toObject();
    delete responseUser.password;

    res.status(201).json({ success: true, message: "User created successfully", data: responseUser });
  } catch (error) {
    console.error("createUser Error:", error);
    res.status(400).json({ success: false, message: "User creation failed", error: error.message });
  }
};

const updateUser = async (req, res) => {
  const { id } = req.params;

  if (!isValidObjectId(id)) {
    return res.status(400).json({ success: false, message: "Invalid user id" });
  }

  delete req.body.createdAt;
  delete req.body.isDeleted;
  req.body.updatedAt = Date.now();

  try {
    const user = await User.findOneAndUpdate(
      { _id: id, isDeleted: false },
      req.body,
      { new: true, runValidators: true }
    ).select("-password");

    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    res.status(200).json({ success: true, message: "User updated successfully", data: user });
  } catch (error) {
    res.status(400).json({ success: false, message: "User update failed", error: error.message });
  }
};

const deleteUser = async (req, res) => {
  const { id } = req.params;

  if (!isValidObjectId(id)) {
    return res.status(400).json({ success: false, message: "Invalid user id" });
  }

  try {
    const user = await User.findOneAndUpdate(
      { _id: id, isDeleted: false },
      { isDeleted: true, updatedAt: Date.now() },
      { new: true }
    );

    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    res.status(200).json({ success: true, message: "User deleted successfully" });
  } catch (error) {
    res.status(500).json({ success: false, message: "User deletion failed", error: error.message });
  }
};

const loginUser = async (req, res) => {
  
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ success: false, message: "Email and password are required" });
  }

  try {
    const user = await User.findOne({ email: email.toLowerCase(), isDeleted: false });

    if (!user) {
      return res.status(401).json({ success: false, message: "Invalid email or password" });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).json({ success: false, message: "Invalid email or password" });
    }

    const token = generateToken(user);
    const userData = user.toObject();
    delete userData.password;

    res.status(200).json({
      success: true,
      message: "Login successful",
      token,
      data: userData,
    });
  } catch (error) {
    console.error("loginUser Error:", error);
    res.status(500).json({ success: false, message: "Login failed", error: error.message });
  }
};

const googleLogin = async (req, res) => {
  const { idToken, accessToken } = req.body;

  if (!idToken && !accessToken) {
    return res.status(400).json({ success: false, message: "Google idToken or accessToken is required" });
  }

  try {
    let email, name, picture;

    if (idToken) {
      // Path 1: Verify id_token (standalone builds with androidClientId / iosClientId)
      const ticket = await googleClient.verifyIdToken({
        idToken,
        audience: process.env.GOOGLE_CLIENT_ID,
      });
      const payload = ticket.getPayload();
      email = payload.email;
      name = payload.name || email.split("@")[0];
      picture = payload.picture || "";
    } else {
      // Path 2: Verify access_token via Google's userinfo endpoint (Expo Go proxy)
      const userInfoResponse = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!userInfoResponse.ok) {
        throw new Error(`Google userinfo failed: ${userInfoResponse.statusText}`);
      }
      const payload = await userInfoResponse.json();
      if (payload.error) {
        throw new Error(`Invalid access token: ${payload.error_description || payload.error}`);
      }
      email = payload.email;
      name = payload.name || email.split("@")[0];
      picture = payload.picture || "";
    }

    if (!email) {
      return res.status(400).json({ success: false, message: "No email returned from Google" });
    }

    let user = await User.findOne({ email: email.toLowerCase(), isDeleted: false });

    // If user doesn't exist → auto-register
    if (!user) {
      // Generate a unique username
      let baseUserName = email.split("@")[0];
      let userName = baseUserName;
      let userExists = await User.findOne({ userName });
      let counter = 1;
      while (userExists) {
        userName = `${baseUserName}${counter}`;
        userExists = await User.findOne({ userName });
        counter++;
      }

      // Generate a unique placeholder mobile number
      let mobileNumber = Math.floor(1000000000 + Math.random() * 9000000000);
      let mobileExists = await User.findOne({ mobileNumber });
      while (mobileExists) {
        mobileNumber = Math.floor(1000000000 + Math.random() * 9000000000);
        mobileExists = await User.findOne({ mobileNumber });
      }

      // Fetch and convert Google profile picture URL to base64
      let userImage = picture;
      if (picture) {
        try {
          const imgResponse = await fetch(picture);
          const arrayBuffer = await imgResponse.arrayBuffer();
          const buffer = Buffer.from(arrayBuffer);
          const base64 = buffer.toString("base64");
          const contentType = imgResponse.headers.get("content-type") || "image/jpeg";
          userImage = `data:${contentType};base64,${base64}`;
        } catch (err) {
          // Fallback: store the URL directly
          userImage = picture;
        }
      }

      const userId = await generateUserId();
      const salt = await bcrypt.genSalt(10);
      const hashedPassword = await bcrypt.hash(userId + Date.now().toString(), salt);

      user = new User({
        fullName: name,
        userName,
        userId,
        email: email.toLowerCase(),
        mobileNumber,
        password: hashedPassword,
        userImage,
      });

      await user.save();
      console.log(`[Google Login] New user auto-registered: ${email}`);
    } else {
      console.log(`[Google Login] Existing user logged in: ${email}`);
    }

    const tokenJwt = generateToken(user);
    const userData = user.toObject();
    delete userData.password;

    res.status(200).json({
      success: true,
      message: "Google login successful",
      token: tokenJwt,
      data: userData,
    });
  } catch (error) {
    console.error("googleLogin Error:", error);
    res.status(500).json({
      success: false,
      message: "Google login failed",
      error: error.message,
    });
  }
};

const checkUsername = async (req, res) => {
  const { userName } = req.query;
  if (!userName || userName.trim().length < 3) {
    return res.status(400).json({ success: false, message: "Username must be at least 3 characters." });
  }
  try {
    const existing = await User.findOne({
      userName: { $regex: `^${userName.trim()}$`, $options: "i" },
    });
    res.status(200).json({ success: true, available: !existing });
  } catch (error) {
    res.status(500).json({ success: false, message: "Check failed.", error: error.message });
  }
};

const checkEmail = async (req, res) => {
  const { email } = req.query;
  
  if (!email || !email.trim()) {
    return res.status(400).json({ success: false, message: "Email is required." });
  }
  try {
    const existing = await User.findOne({ email: email.trim().toLowerCase() });
    res.status(200).json({ success: true, available: !existing });  
  } catch (error) {
    res.status(500).json({ success: false, message: "Check failed.", error: error.message });
  }
};

const forgotPassword = async (req, res) => {
  const { email } = req.body;
  if (!email) {
    return res.status(400).json({ success: false, message: "Email is required" });
  }

  try {
    const user = await User.findOne({ email: email.toLowerCase(), isDeleted: false });
    if (!user) {
      return res.status(404).json({ success: false, message: "User not found with this email." });
    }

    const otp = Math.floor(100000 + Math.random() * 900000);
    console.log(`[Forgot Password] Generated OTP for ${email}: ${otp}`);
    user.resetPasswordOtp = otp;
    user.resetPasswordExpires = Date.now() + 15 * 60 * 1000;
    await user.save();


    await sendResetPasswordEmail(email, otp);

    res.status(200).json({ success: true, message: "OTP sent to your registered email." });
  } catch (error) {
    console.error("Failed to send forgot password email:", error);
    res.status(500).json({ success: false, message: "Failed to send OTP.", error: error.message });
  }
};

const verifyResetOtp = async (req, res) => {
  const { email, otp } = req.body;

  if (!email || !otp) {
    return res.status(400).json({ success: false, message: "Email and OTP are required" });
  }

  try {
    const user = await User.findOne({
      email: email.toLowerCase(),
      isDeleted: false,
      resetPasswordOtp: Number(otp),
      resetPasswordExpires: { $gt: Date.now() },
    });

    if (!user) {
      return res.status(400).json({ success: false, message: "Invalid or expired OTP" });
    }

    res.status(200).json({ success: true, message: "OTP verified successfully" });
  } catch (error) {
    res.status(500).json({ success: false, message: "Server error", error: error.message });
  }
};

const resetPassword = async (req, res) => {
  const { email, otp, password, confirmPassword } = req.body;

  if (!email || !otp || !password || !confirmPassword) {
    return res.status(400).json({ success: false, message: "All fields are required" });
  }

  if (password !== confirmPassword) {
    return res.status(400).json({ success: false, message: "Passwords do not match" });
  }

  try {
    const user = await User.findOne({
      email: email.toLowerCase(),
      isDeleted: false,
      resetPasswordOtp: Number(otp),
      resetPasswordExpires: { $gt: Date.now() },
    });

    if (!user) {
      return res.status(400).json({ success: false, message: "Invalid or expired OTP" });
    }

    const salt = await bcrypt.genSalt(10);
    user.password = await bcrypt.hash(password, salt);

    // Clear OTP fields
    user.resetPasswordOtp = undefined;
    user.resetPasswordExpires = undefined;

    await user.save();

    res.status(200).json({ success: true, message: "Password reset successfully" });
  } catch (error) {
    res.status(500).json({ success: false, message: "Server error", error: error.message });
  }
};

module.exports = { getUsers, getUser, createUser, updateUser, deleteUser, loginUser, googleLogin, generateUserId, checkUsername, checkEmail, forgotPassword, verifyResetOtp, resetPassword };
