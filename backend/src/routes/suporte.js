const express = require('express');
const router = express.Router();
const suporteController = require('../controllers/suporteController');
const auth = require('../middlewares/auth');
const adminAuth = require('../middlewares/adminAuth');

// Rotas do usuário autenticado
router.get('/me', auth, suporteController.listMyTickets);
router.post('/chamados', auth, suporteController.createTicket);
router.get('/chamados/:id/mensagens', auth, suporteController.getMyTicketMessages);
router.post('/chamados/:id/mensagens', auth, suporteController.sendMyMessage);
router.get('/unread-count', auth, suporteController.getUnreadCount);

// Rotas administrativas (Portal Manager)
router.get('/admin/chamados', auth, adminAuth, suporteController.listAllTicketsAdmin);
router.get('/admin/chamados/:id/mensagens', auth, adminAuth, suporteController.getTicketMessagesAdmin);
router.post('/admin/chamados/:id/mensagens', auth, adminAuth, suporteController.sendAdminReply);
router.patch('/admin/chamados/:id/status', auth, adminAuth, suporteController.updateTicketStatusAdmin);

module.exports = router;
