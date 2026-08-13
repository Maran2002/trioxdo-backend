// const dotenv = require('dotenv');
// dotenv.config({ path: '../.env' });
const mongoose = require('mongoose');

const connectDB = async () => {
  try {  
    const conn = await mongoose.connect(process.env.MONGODB_URI, {
      serverSelectionTimeoutMS: 5000,
      family: 4
    });

  } catch (error) {
    console.error("MongoDB Connection Error Detail:", error);
    process.exit(1);
  }
};


module.exports = connectDB;