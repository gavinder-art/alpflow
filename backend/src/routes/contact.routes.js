const router = require('express').Router();
const multer = require('multer');
const path = require('path');
const contactController = require('../controllers/contact.controller');
const Responder = require('../utils/responder');

// Enforce limits and validate file type
const upload = multer({
  dest: 'uploads/',
  limits: {
    fileSize: 5 * 1024 * 1024 // Max 5MB file size
  },
  fileFilter: (req, file, cb) => {
    const allowedExtensions = ['.csv', '.xlsx', '.xls'];
    const allowedMimeTypes = [
      'text/csv',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-excel'
    ];

    const ext = path.extname(file.originalname).toLowerCase();
    const isAllowedExt = allowedExtensions.includes(ext);
    const isAllowedMime = allowedMimeTypes.includes(file.mimetype);

    if (isAllowedExt && isAllowedMime) {
      cb(null, true);
    } else {
      cb(new Error('Invalid file type. Only CSV and Excel (.xlsx) files are supported.'));
    }
  }
});

router.post('/upload', (req, res, next) => {
  // Handle multer upload errors gracefully
  upload.single('file')(req, res, (err) => {
    if (err) {
      return Responder.badRequest(res, err.message);
    }
    next();
  });
}, contactController.upload);

router.post('/upload-mapped', contactController.uploadMapped);

module.exports = router;
