const nodemailer = require("nodemailer");

// Create reusable transporter object using env configuration
const createTransporter = () => {
  return nodemailer.createTransport({
    service: "Gmail",
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
};

// Generates premium HTML email design matching the trioXdo dark theme
const generateHtmlTemplate = (title, message, otp) => {
  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title}</title>
  <style>
    body {
      background-color: #0F1115;
      color: #E5E7EB;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      margin: 0;
      padding: 40px 20px;
    }
    .container {
      max-width: 500px;
      margin: 0 auto;
      background-color: #1E222B;
      border: 1px solid #2D323C;
      border-radius: 16px;
      padding: 32px;
      text-align: center;
      box-shadow: 0 10px 15px -3px rgba(0, 0, 0, 0.3);
    }
    .logo {
      font-size: 24px;
      font-weight: bold;
      color: #FF5A5A;
      margin-bottom: 24px;
      text-transform: uppercase;
      letter-spacing: 2px;
    }
    .title {
      font-size: 20px;
      font-weight: 600;
      color: #FFFFFF;
      margin-bottom: 16px;
    }
    .message {
      font-size: 15px;
      line-height: 1.6;
      color: #9CA3AF;
      margin-bottom: 24px;
    }
    .otp-code {
      font-size: 36px;
      font-weight: bold;
      letter-spacing: 8px;
      color: #FF5A5A;
      background-color: #2D323C;
      border: 1px dashed #FF5A5A;
      padding: 16px 24px;
      border-radius: 12px;
      display: inline-block;
      margin-bottom: 24px;
    }
    .validity {
      font-size: 13px;
      color: #6B7280;
      margin-bottom: 32px;
    }
    .footer {
      font-size: 12px;
      color: #4B5563;
      border-top: 1px solid #2D323C;
      padding-top: 20px;
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="logo">trioXdo</div>
    <div class="title">${title}</div>
    <div class="message">${message}</div>
    <div class="otp-code">${otp}</div>
    <div class="validity">This code is valid for 15 minutes. Please do not share it with anyone.</div>
    <div class="footer">
      If you did not request this email, please ignore it.<br>
      &copy; 2026 trioXdo. All rights reserved.
    </div>
  </div>
</body>
</html>
  `;
};

const sendOtpEmail = async (email, otp) => {
  const transporter = createTransporter();
  const title = "Verify Your Account";
  const message = "Thank you for registering at trioXdo App. Use the verification code below to complete your account registration:";
  
  const mailOptions = {
    from: process.env.SMTP_FROM || `"Trioxdo" <${process.env.SMTP_USER}>`,
    to: email,
    subject: "Verification OTP - trioXdo",
    text: `Here is your OTP for verification at trioXdo App. OTP: ${otp}. It is valid for 15 minutes.`,
    html: generateHtmlTemplate(title, message, otp),
  };

  await transporter.sendMail(mailOptions);
};

const sendResetPasswordEmail = async (email, otp) => {
  const transporter = createTransporter();
  const title = "Password Reset Request";
  const message = "We received a request to reset your password. Use the security code below to complete your password reset:";
  
  const mailOptions = {
    from: process.env.SMTP_FROM || `"Trioxdo" <${process.env.SMTP_USER}>`,
    to: email,
    subject: "Password Reset OTP - trioXdo",
    text: `Your OTP for password reset is ${otp}. It is valid for 15 minutes.`,
    html: generateHtmlTemplate(title, message, otp),
  };

  await transporter.sendMail(mailOptions);
};

module.exports = {
  sendOtpEmail,
  sendResetPasswordEmail,
};
