const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const router = express.Router();
const filesController = require('../controllers/files.controller');
const { authenticate, requireAdmin } = require('../middleware/auth.middleware');
const config = require('../config/env');

const tempUploadDir = path.join(config.uploadDir, '_tmp');
if (!fs.existsSync(tempUploadDir)) {
  fs.mkdirSync(tempUploadDir, { recursive: true });
}

const upload = multer({
  dest: tempUploadDir,
  limits: { fileSize: config.maxFileSizeBytes },
});

router.get('/', authenticate, filesController.getFiles);
router.post('/upload', authenticate, upload.single('file'), filesController.uploadMultipart);
router.post('/init', authenticate, filesController.initChunkUpload);
router.post(
  '/:fileId/chunk',
  authenticate,
  express.raw({ type: '*/*', limit: '20mb' }),
  filesController.uploadChunk
);
router.get('/:fileId/download', authenticate, filesController.downloadFile);
router.delete('/:fileId', authenticate, requireAdmin, filesController.deleteFile);

module.exports = router;
