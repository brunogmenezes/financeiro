const express = require('express');
const router = express.Router();
const iaController = require('../controllers/iaController');
const authMiddleware = require('../middlewares/auth');

router.use(authMiddleware);

router.post('/dicas', iaController.getDicas);
router.get('/historico', iaController.getHistorico);
router.delete('/historico', iaController.clearHistorico);
router.post('/chat', iaController.chat);

module.exports = router;
