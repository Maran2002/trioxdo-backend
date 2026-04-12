const User = require("../models/User");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const nodemailer = require("nodemailer");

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

const supabaseLogin = async (req, res) => {
  const token = req.body.token || req.body.accessToken;

  if (!token) {
    return res.status(400).json({ success: false, message: "Supabase token required" });
  }

  try {
    const response = await fetch(`${process.env.SUPABASE_URL}/auth/v1/user`, {
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: process.env.SUPABASE_SERVICE_ROLE_KEY
      }
    });

    if (!response.ok) {
      throw new Error(`Failed to verify Supabase token: ${response.statusText}`);
    }

    const payload = await response.json();
    const email = payload.email;
    const name = payload.user_metadata?.full_name || payload.user_metadata?.name || email.split("@")[0];
    const picture = payload.user_metadata?.avatar_url || payload.user_metadata?.picture;

    if (!email) {
      return res.status(400).json({ success: false, message: "No email returned from Supabase" });
    }

    let user = await User.findOne({ email: email.toLowerCase(), isDeleted: false });

    // If user doesn't exist → create one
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

      // Generate a placeholder unique mobile number
      let mobileNumber = Math.floor(1000000000 + Math.random() * 9000000000);
      let mobileExists = await User.findOne({ mobileNumber });
      while (mobileExists) {
        mobileNumber = Math.floor(1000000000 + Math.random() * 9000000000);
        mobileExists = await User.findOne({ mobileNumber });
      }

      // Fetch and convert Google picture URL to base64
      let userImage = picture || "";
      if (picture) {
        try {
          const response = await fetch(picture);
          const arrayBuffer = await response.arrayBuffer();
          const buffer = Buffer.from(arrayBuffer);
          const base64 = buffer.toString('base64');
          const contentType = response.headers.get('content-type') || 'image/jpeg';
          userImage = `data:${contentType};base64,${base64}`;
        } catch (err) {
          // Fallback to URL if fetching fails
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
    }

    const tokenJwt = generateToken(user);
    const userData = user.toObject();
    delete userData.password;

    res.status(200).json({
      success: true,
      message: "Supabase login successful",
      token: tokenJwt,
      data: userData,
    });
  } catch (error) {
    console.error("supabaseLogin Error:", error);
    res.status(500).json({
      success: false,
      message: "Supabase login failed",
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
    user.resetPasswordOtp = otp;
    user.resetPasswordExpires = Date.now() + 15 * 60 * 1000;
    await user.save();

    const transporter = nodemailer.createTransport({
      service: "Gmail",
      auth: {
        user: "elamaranvikki@gmail.com",
        pass: "rhpx ppkp fuiq wtmg",
      },
    });

    const mailOptions = {
      from: "elamaranvikki@gmail.com",
      to: email,
      subject: `Password Reset OTP - trioXdo`,
      text: `Your OTP for password reset is ${otp}. It is valid for 15 minutes. Please don't share it with anyone.`,
    };

    await transporter.sendMail(mailOptions);

    res.status(200).json({ success: true, message: "OTP sent to your registered email." });
  } catch (error) {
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

module.exports = { getUsers, getUser, createUser, updateUser, deleteUser, loginUser, supabaseLogin, generateUserId, checkUsername, checkEmail, forgotPassword, verifyResetOtp, resetPassword };
