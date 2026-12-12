const jwt = require('jsonwebtoken');
const pool = require('../config/database');

const authMiddleware = async (req, res, next) => {
  const token = req.headers.authorization?.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'Token não fornecido' });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    
    // Buscar usuário e verificar status PRO / Trial
    const result = await pool.query(
      'SELECT id, nome, email, is_pro, is_trial, pro_expires_at, is_admin FROM usuarios WHERE id = $1', 
      [decoded.id]
    );
    
    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Usuário não encontrado' });
    }
    
    let user = result.rows[0];
    
    // Verificar se o acesso PRO ou Trial de 7 dias expirou
    if (user.is_pro && user.pro_expires_at && !user.is_admin) {
      const now = new Date();
      if (now > new Date(user.pro_expires_at)) {
        // Expirou! Atualizar no banco e voltar para o plano normal
        await pool.query('UPDATE usuarios SET is_pro = false, is_trial = false WHERE id = $1', [user.id]);
        user.is_pro = false;
        user.is_trial = false;
        console.log(`⏳ Acesso PRO/Trial do usuário ${user.email} expirou e voltou para o plano normal.`);
      }
    }
    
    req.user = user;
    req.userId = user.id;
    next();
  } catch (error) {
    console.error('Erro no Auth Middleware:', error);
    return res.status(401).json({ error: 'Token inválido ou expirado' });
  }
};

module.exports = authMiddleware;

