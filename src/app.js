const express = require("express");
const cors = require("cors");
const connectDB = require("./config/database");
const nodemailer = require("nodemailer");
const dotenv = require("dotenv");
const path = require("path");
const Otp = require("./models/Otp");
dotenv.config({ path: path.join(__dirname, "../.env") });

const app = express();

// Connect to database
connectDB();

// Middleware
app.use(cors({ origin: "*" }));
app.use(express.json({ limit: "10mb" })); // 10mb to allow base64 image payloads
app.use(express.urlencoded({ extended: true, limit: "10mb" }));

// Security Header Validation Middleware
app.use((req, res, next) => {
  // Exclude health check from validation if you want, but for now we validate all
  if (req.path === "/api/health") return next();
  
  const clientKey = req.headers["x-trioxdo-app-key-touch-up"];
  if (clientKey !== "unknown-anxiety-oppose") {
    return res.status(403).json({ success: false, message: "Forbidden: Invalid App Key" });
  }
  next();
});

// Routes
app.use("/api/users", require("./routes/userRoutes"));
app.use("/api/tasks", require("./routes/taskRoutes"));
app.use("/api/todos", require("./routes/todoRoutes"));
app.use("/api/profile", require("./routes/profileRoutes"));
app.use("/api/notifications", require("./routes/notificationRoutes"));
app.use("/api/analytics", require("./routes/analyticsRoutes"));

// Health check route
app.get("/api/health", (req, res) => {
  res.json({ message: "Server is running!" });
});


// OTP email route
app.post("/send-otp-mail", async (req, res) => {
  const { email } = req.body;

  if (!email) {
    return res.status(400).send({ success: false, message: "Email is required." });
  }

  // Generate a random 6-digit OTP
  const generatedOtp = Math.floor(100000 + Math.random() * 900000);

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
    subject: `Verification OTP - trioXdo`,
    text: `Here is your OTP for verification at trioXdo App. OTP: ${generatedOtp}. Please don't share it with anyone.`,
  };

  try {
    await transporter.sendMail(mailOptions);

    const otp = new Otp({
      otp: generatedOtp,
      email: email.toLowerCase(),
    });

    await otp.save();
    res.status(200).send({ success: true, message: "Email sent successfully!" });
  } catch (error) {
    res.status(500).send({ success: false, message: "Failed to send email." });
  }
});

// Verify OTP route
app.post("/verify-otp", async (req, res) => {
  const { email, otp } = req.body;

  if (!email || !otp) {
    return res.status(400).send({ success: false, message: "Email and OTP are required." });
  }

  try {
    // Find the most recent unused OTP for this email
    const otpRecord = await Otp.findOne({
      email: email.toLowerCase(),
      isUsed: false,
    }).sort({ createdAt: -1 });

    if (!otpRecord) {
      return res.status(404).send({ success: false, message: "No valid OTP found. Please request a new one." });
    }

    if (otpRecord.otp !== Number(otp)) {
      return res.status(401).send({ success: false, message: "Invalid OTP. Please try again." });
    }

    // Mark OTP as used
    otpRecord.isUsed = true;
    await otpRecord.save();

    res.status(200).send({ success: true, message: "OTP verified successfully!" });
  } catch (error) {
    res.status(500).send({ success: false, message: "Failed to verify OTP." });
  }
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({ message: "Route not found" });
});


// Error handling middleware
app.use((error, req, res, next) => {
  res.status(500).json({ message: "Server error" });
});

const PORT = process.env.PORT || 5000;

if (process.env.NODE_ENV !== "production") {
  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
}

module.exports = app;
