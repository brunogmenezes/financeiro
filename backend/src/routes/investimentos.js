const express = require('express');
const router = express.Router();
const multer = require('multer');
const investimentosController = require('../controllers/investimentosController');
const authMiddleware = require('../middlewares/auth');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 } // 15MB
});

router.use(authMiddleware);

router.get('/', investimentosController.getAll);
router.get('/cotacao/:ticker', investimentosController.getCotacaoB3);
router.post('/atualizar-cotacoes', investimentosController.atualizarCotacoesB3);
router.post('/analyze-note', upload.single('note'), investimentosController.analyzeNote);
router.post('/confirm-import', investimentosController.confirmImport);
router.post('/', investimentosController.create);
router.put('/:id', investimentosController.update);
router.delete('/:id', investimentosController.delete);

module.exports = router;
