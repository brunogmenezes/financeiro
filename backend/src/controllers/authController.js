const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../config/database');
const { registrarLog } = require('./logsController');
const { OAuth2Client } = require('google-auth-library');
const crypto = require('crypto');

const client = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);
const TRIAL_DAYS = 7;

function buildTrialExpiryDate() {
  const expiry = new Date();
  expiry.setDate(expiry.getDate() + TRIAL_DAYS);
  return expiry;
}

async function syncProExpiration(user) {
  if (!user) return user;
  if (user.is_pro && !user.is_admin && user.pro_expires_at) {
    if (new Date() > new Date(user.pro_expires_at)) {
      await pool.query(
        'UPDATE usuarios SET is_pro = false, is_trial = false WHERE id = $1',
        [user.id]
      );
      user.is_pro = false;
      user.is_trial = false;
      console.log(`⏳ Acesso PRO/Trial do usuário ${user.email || user.id} expirou e voltou para o plano normal.`);
    }
  }
  return user;
}

// Login com Google
exports.googleLogin = async (req, res) => {
  try {
    const { token: idToken } = req.body;
    
    // Verificar token do Google
    const ticket = await client.verifyIdToken({
      idToken,
      audience: process.env.GOOGLE_CLIENT_ID
    });
    
    const payload = ticket.getPayload();
    const { email, name: nome, sub: google_id } = payload;
    
    // Buscar usuário por email ou google_id
    let userResult = await pool.query('SELECT * FROM usuarios WHERE email = $1 OR google_id = $2', [email, google_id]);
    let user;
    
    if (userResult.rows.length === 0) {
      // Criar novo usuário com 7 dias de teste grátis no modo PRO
      const randomPassword = crypto.randomBytes(16).toString('hex');
      const hashedPassword = await bcrypt.hash(randomPassword, 10);
      const trialExpiresAt = buildTrialExpiryDate();
      
      const insertResult = await pool.query(
        `INSERT INTO usuarios (nome, email, senha, google_id, is_pro, is_trial, trial_used, pro_expires_at)
         VALUES ($1, $2, $3, $4, TRUE, TRUE, TRUE, $5)
         RETURNING id, nome, email, cor_tema, whatsapp, is_admin, is_pro, is_trial, pro_expires_at`,
        [nome, email, hashedPassword, google_id, trialExpiresAt]
      );
      user = insertResult.rows[0];
      
      // Registrar log
      await registrarLog(user.id, user.nome, 'CRIAR', 'usuarios', user.id, `Novo usuário via Google (Trial PRO ${TRIAL_DAYS} dias): ${email}`);

      // Enviar e-mail de boas-vindas
      const { sendEmailTemplate } = require('../services/emailService');
      sendEmailTemplate({
        to: email,
        templateSlug: 'welcome',
        variables: { nome, email }
      }).catch(err => console.error('Erro ao enviar e-mail de boas-vindas Google:', err.message));
    } else {
      user = userResult.rows[0];
      // Se o usuário existia mas não tinha google_id vinculado, vincular agora
      if (!user.google_id) {
        await pool.query('UPDATE usuarios SET google_id = $1 WHERE id = $2', [google_id, user.id]);
        user.google_id = google_id;
      }
      await syncProExpiration(user);
    }
    
    // Gerar token JWT
    const jwtToken = jwt.sign({ id: user.id }, process.env.JWT_SECRET, { expiresIn: '7d' });
    
    // Registrar log de login
    await registrarLog(user.id, user.nome, 'LOGIN', 'usuarios', user.id, `Login via Google: ${email}`);
    
    res.json({
      token: jwtToken,
      user: {
        id: user.id,
        nome: user.nome,
        email: user.email,
        cor_tema: user.cor_tema || 'roxo',
        whatsapp: user.whatsapp || '',
        is_admin: user.is_admin,
        is_pro: Boolean(user.is_pro),
        is_trial: Boolean(user.is_trial),
        pro_expires_at: user.pro_expires_at || null
      }
    });

    // Atualizar atividade em background
    pool.query('UPDATE usuarios SET ultimo_login = NOW(), ultima_atividade = NOW() WHERE id = $1', [user.id]);
  } catch (error) {
    console.error('Erro no Google Login:', error);
    res.status(401).json({ error: 'Falha na autenticação com o Google' });
  }
};

// Registrar usuário
exports.register = async (req, res) => {
  try {
    const { nome, email, senha } = req.body;

    // Verifica se usuário já existe
    const userExists = await pool.query('SELECT * FROM usuarios WHERE email = $1', [email]);
    if (userExists.rows.length > 0) {
      return res.status(400).json({ error: 'Email já cadastrado' });
    }

    // Hash da senha
    const hashedPassword = await bcrypt.hash(senha, 10);
    const trialExpiresAt = buildTrialExpiryDate();

    // Inserir usuário já com 7 dias de teste grátis no modo PRO
    const result = await pool.query(
      `INSERT INTO usuarios (nome, email, senha, is_pro, is_trial, trial_used, pro_expires_at)
       VALUES ($1, $2, $3, TRUE, TRUE, TRUE, $4)
       RETURNING id, nome, email, is_pro, is_trial, pro_expires_at`,
      [nome, email, hashedPassword, trialExpiresAt]
    );

    // Registrar log
    await registrarLog(
      result.rows[0].id,
      result.rows[0].nome,
      'CRIAR',
      'usuarios',
      result.rows[0].id,
      `Novo usuário registrado (Trial PRO ${TRIAL_DAYS} dias): ${nome} (${email})`
    );

    // Enviar e-mail de boas-vindas
    const { sendEmailTemplate } = require('../services/emailService');
    sendEmailTemplate({
      to: email,
      templateSlug: 'welcome',
      variables: { nome, email }
    }).catch(err => console.error('Erro ao enviar e-mail de boas-vindas:', err.message));

    res.status(201).json({
      message: `Usuário criado com sucesso! Você ganhou ${TRIAL_DAYS} dias grátis no plano PRO.`,
      user: result.rows[0]
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Erro ao registrar usuário' });
  }
};

// Login
exports.login = async (req, res) => {
  try {
    const { email, senha } = req.body;

    // Buscar usuário por email ou username
    const result = await pool.query('SELECT * FROM usuarios WHERE email = $1 OR username = $1', [email]);
    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Credenciais inválidas' });
    }

    const user = result.rows[0];

    // Verificar senha
    const isValidPassword = await bcrypt.compare(senha, user.senha);
    if (!isValidPassword) {
      return res.status(401).json({ error: 'Credenciais inválidas' });
    }

    // Verificar se o trial ou plano PRO expirou antes de responder
    await syncProExpiration(user);

    // Gerar token
    const token = jwt.sign({ id: user.id }, process.env.JWT_SECRET, { expiresIn: '7d' });

    // Registrar log de login
    await registrarLog(
      user.id,
      user.nome,
      'LOGIN',
      'usuarios',
      user.id,
      `Login realizado: ${user.email}`
    );

    res.json({
      token,
      user: {
        id: user.id,
        nome: user.nome,
        email: user.email,
        cor_tema: user.cor_tema || 'roxo',
        whatsapp: user.whatsapp || '',
        is_admin: user.is_admin,
        is_pro: Boolean(user.is_pro),
        is_trial: Boolean(user.is_trial),
        pro_expires_at: user.pro_expires_at || null
      }
    });

    // Atualizar atividade em background
    pool.query('UPDATE usuarios SET ultimo_login = NOW(), ultima_atividade = NOW() WHERE id = $1', [user.id]);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Erro ao fazer login' });
  }
};

// Obter perfil do usuário
exports.getPerfil = async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, nome, email, cor_tema, whatsapp, created_at, onboarding_completed,
              is_admin, is_pro, is_trial, trial_used, pro_expires_at,
              (google_id IS NOT NULL) as is_google
       FROM usuarios WHERE id = $1`,
      [req.userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Usuário não encontrado' });
    }

    const user = await syncProExpiration(result.rows[0]);
    res.json(user);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Erro ao buscar perfil' });
  }
};

// Atualizar perfil do usuário
exports.updatePerfil = async (req, res) => {
  try {
    const { nome, email, senhaAtual, novaSenha, corTema, whatsapp } = req.body;
    const userId = req.userId;

    // Buscar usuário atual
    const userResult = await pool.query('SELECT * FROM usuarios WHERE id = $1', [userId]);
    if (userResult.rows.length === 0) {
      return res.status(404).json({ error: 'Usuário não encontrado' });
    }

    const user = userResult.rows[0];

    // Se está alterando a senha, validar senha atual
    if (novaSenha) {
      if (!senhaAtual) {
        return res.status(400).json({ error: 'Senha atual é obrigatória para alterar a senha' });
      }

      const isValidPassword = await bcrypt.compare(senhaAtual, user.senha);
      if (!isValidPassword) {
        return res.status(401).json({ error: 'Senha atual incorreta' });
      }
    }

    // Verificar se o email já está sendo usado por outro usuário
    if (email !== user.email) {
      const emailExists = await pool.query('SELECT * FROM usuarios WHERE email = $1 AND id != $2', [email, userId]);
      if (emailExists.rows.length > 0) {
        return res.status(400).json({ error: 'Email já está sendo usado por outro usuário' });
      }
    }

    // Preparar atualização (usar valores existentes se não enviados no body)
    const finalNome = nome || user.nome;
    const finalEmail = email || user.email;
    const finalCorTema = corTema || user.cor_tema || 'roxo';
    const finalWhatsapp = whatsapp !== undefined ? whatsapp : user.whatsapp;

    let query = 'UPDATE usuarios SET nome = $1, email = $2, cor_tema = $3, whatsapp = $4';
    let params = [finalNome, finalEmail, finalCorTema, finalWhatsapp];
    
    if (novaSenha) {
      const hashedPassword = await bcrypt.hash(novaSenha, 10);
      query += ', senha = $5';
      params.push(hashedPassword);
    }
    
    query += ` WHERE id = $${params.length + 1} RETURNING id, nome, email, cor_tema, whatsapp`;
    params.push(userId);

    // Atualizar usuário
    const result = await pool.query(query, params);

    // Registrar log
    await registrarLog(
      userId,
      user.nome,
      'EDITAR',
      'usuarios',
      userId,
      `Perfil atualizado: ${finalNome} (${finalEmail})${novaSenha ? ' - Senha alterada' : ''}`
    );

    res.json({ 
      message: 'Perfil atualizado com sucesso', 
      user: result.rows[0] 
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Erro ao atualizar perfil' });
  }
};

// Marcar onboarding como concluído
exports.completeOnboarding = async (req, res) => {
  try {
    await pool.query('UPDATE usuarios SET onboarding_completed = TRUE WHERE id = $1', [req.userId]);
    res.json({ ok: true, message: 'Onboarding concluído' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Erro ao concluir onboarding' });
  }
};

