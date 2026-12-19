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

// Solicitar recuperação de senha por e-mail
exports.forgotPassword = async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email) {
      return res.status(400).json({ error: 'Informe seu e-mail cadastrado.' });
    }

    const genericSuccess = {
      message: 'Se existir uma conta com este e-mail, enviaremos um link para redefinir sua senha em instantes.'
    };

    const userRes = await pool.query(
      'SELECT id, nome, email FROM usuarios WHERE LOWER(email) = $1 LIMIT 1',
      [email]
    );
    if (userRes.rows.length === 0) {
      return res.json(genericSuccess);
    }

    const user = userRes.rows[0];
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hora

    await pool.query(
      'UPDATE usuarios SET reset_password_token = $1, reset_password_expires = $2 WHERE id = $3',
      [tokenHash, expiresAt, user.id]
    );

    // Resolver URL base do sistema (smtp_config -> env -> prosperaconta.com.br)
    let systemUrl = process.env.SYSTEM_URL || 'https://prosperaconta.com.br';
    try {
      const cfg = await pool.query('SELECT system_url FROM smtp_config LIMIT 1');
      if (cfg.rows[0]?.system_url) systemUrl = cfg.rows[0].system_url;
    } catch {
      // usa fallback
    }
    const baseUrl = String(systemUrl).replace(/\/+$/, '');
    const resetLink = `${baseUrl}/redefinir-senha?token=${rawToken}`;

    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 28px; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px;">
        <h2 style="margin: 0 0 12px; color: #0f172a; font-size: 20px;">Redefinição de senha — Prospera Conta</h2>
        <p style="color: #475569; font-size: 15px; line-height: 1.6;">
          Olá, <strong>${user.nome}</strong>! Recebemos uma solicitação para redefinir a senha da sua conta.
        </p>
        <div style="text-align: center; margin: 28px 0;">
          <a href="${resetLink}" style="display: inline-block; padding: 13px 26px; background: #4f46e5; color: #ffffff; text-decoration: none; font-weight: 600; border-radius: 10px; font-size: 15px;">
            Redefinir minha senha
          </a>
        </div>
        <p style="color: #64748b; font-size: 13px; line-height: 1.5;">
          Este link expira em <strong>1 hora</strong>. Se você não solicitou a troca de senha, pode ignorar este e-mail com segurança.
        </p>
        <p style="color: #94a3b8; font-size: 12px; margin-top: 20px; word-break: break-all;">
          Ou copie o link no navegador: ${resetLink}
        </p>
      </div>
    `;

    const { sendMail } = require('../services/emailService');
    await sendMail({
      to: user.email,
      subject: 'Redefinição de senha — Prospera Conta',
      html,
      text: `Olá, ${user.nome}! Use este link (válido por 1 hora) para redefinir sua senha no Prospera Conta: ${resetLink}`
    });

    await registrarLog(user.id, user.nome, 'EDITAR', 'usuarios', user.id, 'Solicitação de redefinição de senha enviada por e-mail');

    return res.json(genericSuccess);
  } catch (error) {
    console.error('Erro ao solicitar redefinição de senha:', error);
    res.status(500).json({ error: 'Não foi possível enviar o e-mail de recuperação agora. Tente novamente em instantes.' });
  }
};

// Confirmar nova senha com token válido
exports.resetPassword = async (req, res) => {
  try {
    const rawToken = String(req.body?.token || '').trim();
    const novaSenha = String(req.body?.novaSenha || '');

    if (!rawToken) {
      return res.status(400).json({ error: 'Token de recuperação ausente ou inválido.' });
    }
    if (novaSenha.length < 6) {
      return res.status(400).json({ error: 'A nova senha deve ter pelo menos 6 caracteres.' });
    }

    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

    const userRes = await pool.query(
      `SELECT id, nome, email
       FROM usuarios
       WHERE reset_password_token = $1
         AND reset_password_expires IS NOT NULL
         AND reset_password_expires > CURRENT_TIMESTAMP
       LIMIT 1`,
      [tokenHash]
    );

    if (userRes.rows.length === 0) {
      return res.status(400).json({ error: 'Este link de recuperação é inválido ou já expirou. Solicite um novo link.' });
    }

    const user = userRes.rows[0];
    const hashedPassword = await bcrypt.hash(novaSenha, 10);

    await pool.query(
      `UPDATE usuarios
       SET senha = $1, reset_password_token = NULL, reset_password_expires = NULL
       WHERE id = $2`,
      [hashedPassword, user.id]
    );

    await registrarLog(user.id, user.nome, 'EDITAR', 'usuarios', user.id, 'Senha redefinida via link de recuperação');

    res.json({ message: 'Senha redefinida com sucesso! Agora você já pode entrar com sua nova senha.' });
  } catch (error) {
    console.error('Erro ao redefinir senha:', error);
    res.status(500).json({ error: 'Erro ao redefinir senha. Tente novamente.' });
  }
};

