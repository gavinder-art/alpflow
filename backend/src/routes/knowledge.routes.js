const router = require('express').Router();
const multer = require('multer');
const knowledgeController = require('../controllers/knowledge.controller');

const MAX_PDF_BYTES = 10 * 1024 * 1024;
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PDF_BYTES, files: 1 }
});

function handlePdfUpload(req, res, next) {
  upload.single('file')(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ success: false, message: 'PDF file exceeds the 10 MB maximum size.' });
    }
    return res.status(400).json({ success: false, message: err.message || 'File upload failed.' });
  });
}

router.get('/', knowledgeController.listKnowledgeBases);
router.get('/:id', knowledgeController.getKnowledgeBaseById);
router.post('/pdf', handlePdfUpload, knowledgeController.createPdfKnowledgeBase);
router.post('/url', knowledgeController.createUrlKnowledgeBase);
router.post('/text', knowledgeController.createTextKnowledgeBase);
router.put('/:id', knowledgeController.updateKnowledgeBase);
router.post('/:id/sync', knowledgeController.syncKnowledgeBase);
router.delete('/:id', knowledgeController.deleteKnowledgeBase);
router.post('/search-test', knowledgeController.searchTestKnowledgeBase);

module.exports = router;
