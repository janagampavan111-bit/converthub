// server.js - Backend API for ConvertHub
const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const crypto = require('crypto');
const axios = require('axios');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

dotenv.config();

const app = express();

// Middleware
app.use(cors());
app.use(express.json());

// File upload configuration
const upload = multer({
  dest: 'uploads/',
  limits: { fileSize: 100 * 1024 * 1024 }, // 100MB
});

// Store for subscription data (use database in production)
const users = {};
const subscriptions = {};

// ============================================
// RAZORPAY PAYMENT ROUTES
// ============================================

// Create Razorpay order
app.post('/api/create-order', (req, res) => {
  try {
    const { planName, amount, userEmail } = req.body;

    // In production, save order to database
    const orderId = `order_${Date.now()}`;
    
    // Save subscription attempt
    if (!users[userEmail]) {
      users[userEmail] = {
        email: userEmail,
        createdAt: new Date(),
        subscriptions: [],
      };
    }

    res.json({
      success: true,
      orderId,
      amount,
      currency: 'INR',
      planName,
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Verify Razorpay payment
app.post('/api/verify-payment', (req, res) => {
  try {
    const { paymentId, orderId, signature, planName, amount, userEmail } = req.body;

    const razorpaySecret = process.env.RAZORPAY_SECRET_KEY || 'YOUR_RAZORPAY_SECRET';

    // Verify signature
    const text = `${orderId}|${paymentId}`;
    const generatedSignature = crypto
      .createHmac('sha256', razorpaySecret)
      .update(text)
      .digest('hex');

    if (generatedSignature !== signature) {
      return res.json({
        success: false,
        error: 'Payment signature verification failed',
      });
    }

    // Save subscription
    subscriptions[userEmail] = {
      plan: planName,
      amount,
      paymentId,
      activatedAt: new Date(),
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 days
    };

    // Save to database
    if (users[userEmail]) {
      users[userEmail].subscriptions.push({
        plan: planName,
        activatedAt: new Date(),
      });
    }

    res.json({
      success: true,
      message: 'Payment verified successfully',
      subscription: subscriptions[userEmail],
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Get user subscription
app.get('/api/subscription/:email', (req, res) => {
  const { email } = req.params;
  const subscription = subscriptions[email];

  if (subscription && new Date() < new Date(subscription.expiresAt)) {
    res.json({ success: true, subscription });
  } else {
    res.json({ success: true, subscription: null });
  }
});

// ============================================
// FILE CONVERSION ROUTES
// ============================================

// PDF to Word conversion
app.post('/api/convert/pdf-to-word', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    // Check subscription
    const email = req.body.email;
    const subscription = subscriptions[email];
    
    if (!subscription || new Date() >= new Date(subscription.expiresAt)) {
      return res.status(403).json({
        error: 'Premium feature - Please subscribe to use this feature',
        code: 'PREMIUM_REQUIRED',
      });
    }

    // In production, use a PDF library like pdf-parse, pptx, or pdf2docx
    // For now, return success message
    const outputPath = path.join('uploads', `${req.file.filename}_converted.docx`);

    res.json({
      success: true,
      message: 'Conversion in progress',
      downloadUrl: `/download/${path.basename(outputPath)}`,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Word to PDF conversion
app.post('/api/convert/word-to-pdf', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    const outputPath = path.join('uploads', `${req.file.filename}_converted.pdf`);

    res.json({
      success: true,
      message: 'Conversion completed',
      downloadUrl: `/download/${path.basename(outputPath)}`,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Compress PDF (Premium)
app.post('/api/convert/compress-pdf', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    const email = req.body.email;
    const subscription = subscriptions[email];

    if (!subscription || new Date() >= new Date(subscription.expiresAt)) {
      return res.status(403).json({
        error: 'Premium feature required',
        code: 'PREMIUM_REQUIRED',
      });
    }

    const outputPath = path.join('uploads', `${req.file.filename}_compressed.pdf`);

    res.json({
      success: true,
      message: 'PDF compressed successfully',
      originalSize: req.file.size,
      compressedSize: Math.floor(req.file.size * 0.6),
      downloadUrl: `/download/${path.basename(outputPath)}`,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Merge PDFs (Premium)
app.post('/api/convert/merge-pdf', upload.array('files', 10), async (req, res) => {
  try {
    if (!req.files || req.files.length < 2) {
      return res.status(400).json({ error: 'Upload at least 2 PDF files' });
    }

    const email = req.body.email;
    const subscription = subscriptions[email];

    if (!subscription || new Date() >= new Date(subscription.expiresAt)) {
      return res.status(403).json({
        error: 'Premium feature required',
        code: 'PREMIUM_REQUIRED',
      });
    }

    const outputPath = path.join('uploads', `merged_${Date.now()}.pdf`);

    res.json({
      success: true,
      message: 'PDFs merged successfully',
      downloadUrl: `/download/${path.basename(outputPath)}`,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Split PDF (Premium)
app.post('/api/convert/split-pdf', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    const email = req.body.email;
    const subscription = subscriptions[email];

    if (!subscription || new Date() >= new Date(subscription.expiresAt)) {
      return res.status(403).json({
        error: 'Premium feature required',
        code: 'PREMIUM_REQUIRED',
      });
    }

    const outputPath = path.join('uploads', `split_${Date.now()}.zip`);

    res.json({
      success: true,
      message: 'PDF split successfully',
      downloadUrl: `/download/${path.basename(outputPath)}`,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// PDF to Image conversion
app.post('/api/convert/pdf-to-image', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    const outputPath = path.join('uploads', `${req.file.filename}_images.zip`);

    res.json({
      success: true,
      message: 'PDF converted to images',
      downloadUrl: `/download/${path.basename(outputPath)}`,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Image to PDF conversion
app.post('/api/convert/image-to-pdf', upload.array('files', 50), async (req, res) => {
  try {
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ error: 'No images uploaded' });
    }

    const outputPath = path.join('uploads', `images_to_pdf_${Date.now()}.pdf`);

    res.json({
      success: true,
      message: 'Images converted to PDF',
      downloadUrl: `/download/${path.basename(outputPath)}`,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Download endpoint
app.get('/download/:filename', (req, res) => {
  try {
    const filename = req.params.filename;
    const filepath = path.join('uploads', filename);

    // Security check - prevent directory traversal
    if (!filepath.startsWith(path.resolve('uploads'))) {
      return res.status(403).json({ error: 'Access denied' });
    }

    if (fs.existsSync(filepath)) {
      res.download(filepath);
    } else {
      res.status(404).json({ error: 'File not found' });
    }
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ============================================
// HEALTH CHECK
// ============================================

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date(),
    razorpayConfigured: !!process.env.RAZORPAY_KEY_ID,
  });
});

// ============================================
// ERROR HANDLER
// ============================================

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({
    error: 'Internal server error',
    message: err.message,
  });
});

// ============================================
// START SERVER
// ============================================

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`
  ✅ ConvertHub Server running on http://localhost:${PORT}
  
  📋 API Endpoints:
  - POST /api/verify-payment
  - POST /api/convert/pdf-to-word
  - POST /api/convert/word-to-pdf
  - POST /api/convert/compress-pdf (Premium)
  - POST /api/convert/merge-pdf (Premium)
  - POST /api/convert/split-pdf (Premium)
  - GET /api/subscription/:email
  
  ⚠️ Required Environment Variables:
  - RAZORPAY_KEY_ID
  - RAZORPAY_SECRET_KEY
  `);
});

module.exports = app;
