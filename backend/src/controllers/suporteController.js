const pool = require('../config/database');

// =========================
// ROTAS DO USUÁRIO
// =========================

// Listar chamados do usuário autenticado
exports.listMyTickets = async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT
        c.*,
        (
          SELECT COUNT(*)::int
          FROM suporte_mensagens m
          WHERE m.chamado_id = c.id
            AND m.remetente_tipo = 'admin'
            AND m.lida = FALSE
        ) AS nao_lidas
       FROM suporte_chamados c
       WHERE c.usuario_id = $1
       ORDER BY COALESCE(c.ultima_mensagem_em, c.created_at) DESC`,
      [req.userId]
    );
    res.json(result.rows);
  } catch (error) {
    console.error('Erro ao listar chamados do usuário:', error);
    res.status(500).json({ error: 'Erro ao carregar seus chamados de suporte.' });
  }
};

// Criar novo chamado com a primeira mensagem
exports.createTicket = async (req, res) => {
  const client = await pool.connect();
  try {
    const assuntoRaw = String(req.body.assunto || '').trim();
    const mensagemRaw = String(req.body.mensagem || '').trim();

    if (!mensagemRaw) {
      return res.status(400).json({ error: 'Escreva uma mensagem para iniciar o atendimento.' });
    }

    const assunto = (assuntoRaw || 'Atendimento de Suporte').slice(0, 180);

    await client.query('BEGIN');

    const chamadoResult = await client.query(
      `INSERT INTO suporte_chamados (usuario_id, assunto, status, ultima_mensagem, ultima_mensagem_em, updated_at)
       VALUES ($1, $2, 'aberto', $3, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
       RETURNING *`,
      [req.userId, assunto, mensagemRaw.slice(0, 500)]
    );
    const chamado = chamadoResult.rows[0];

    const msgResult = await client.query(
      `INSERT INTO suporte_mensagens (chamado_id, remetente_id, remetente_tipo, mensagem, lida)
       VALUES ($1, $2, 'usuario', $3, FALSE)
       RETURNING *`,
      [chamado.id, req.userId, mensagemRaw]
    );

    await client.query('COMMIT');

    res.status(201).json({
      chamado: { ...chamado, nao_lidas: 0 },
      mensagem: msgResult.rows[0]
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Erro ao criar chamado de suporte:', error);
    res.status(500).json({ error: 'Erro ao abrir chamado de suporte.' });
  } finally {
    client.release();
  }
};

// Buscar mensagens de um chamado do usuário (marca mensagens do admin como lidas)
exports.getMyTicketMessages = async (req, res) => {
  try {
    const { id } = req.params;
    const chamadoRes = await pool.query(
      'SELECT * FROM suporte_chamados WHERE id = $1 AND usuario_id = $2',
      [id, req.userId]
    );

    if (chamadoRes.rows.length === 0) {
      return res.status(404).json({ error: 'Chamado não encontrado.' });
    }

    await pool.query(
      `UPDATE suporte_mensagens
       SET lida = TRUE
       WHERE chamado_id = $1 AND remetente_tipo = 'admin' AND lida = FALSE`,
      [id]
    );

    const msgsRes = await pool.query(
      `SELECT m.*, u.nome AS remetente_nome
       FROM suporte_mensagens m
       LEFT JOIN usuarios u ON u.id = m.remetente_id
       WHERE m.chamado_id = $1
       ORDER BY m.created_at ASC, m.id ASC`,
      [id]
    );

    res.json({
      chamado: chamadoRes.rows[0],
      mensagens: msgsRes.rows
    });
  } catch (error) {
    console.error('Erro ao carregar mensagens do chamado:', error);
    res.status(500).json({ error: 'Erro ao carregar mensagens.' });
  }
};

// Enviar mensagem em um chamado do usuário
exports.sendMyMessage = async (req, res) => {
  const client = await pool.connect();
  try {
    const { id } = req.params;
    const mensagemRaw = String(req.body.mensagem || '').trim();

    if (!mensagemRaw) {
      return res.status(400).json({ error: 'Digite uma mensagem antes de enviar.' });
    }

    const chamadoRes = await client.query(
      'SELECT * FROM suporte_chamados WHERE id = $1 AND usuario_id = $2',
      [id, req.userId]
    );

    if (chamadoRes.rows.length === 0) {
      return res.status(404).json({ error: 'Chamado não encontrado.' });
    }

    const novoStatus = chamadoRes.rows[0].status === 'resolvido' ? 'aberto' : chamadoRes.rows[0].status;

    await client.query('BEGIN');

    const msgRes = await client.query(
      `INSERT INTO suporte_mensagens (chamado_id, remetente_id, remetente_tipo, mensagem, lida)
       VALUES ($1, $2, 'usuario', $3, FALSE)
       RETURNING *`,
      [id, req.userId, mensagemRaw]
    );

    const updatedChamado = await client.query(
      `UPDATE suporte_chamados
       SET ultima_mensagem = $1,
           ultima_mensagem_em = CURRENT_TIMESTAMP,
           status = $2,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $3
       RETURNING *`,
      [mensagemRaw.slice(0, 500), novoStatus, id]
    );

    await client.query('COMMIT');

    res.status(201).json({
      chamado: updatedChamado.rows[0],
      mensagem: msgRes.rows[0]
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Erro ao enviar mensagem de suporte:', error);
    res.status(500).json({ error: 'Erro ao enviar mensagem.' });
  } finally {
    client.release();
  }
};

// Contagem de mensagens não lidas (funciona tanto para usuário quanto para admin)
exports.getUnreadCount = async (req, res) => {
  try {
    const userRes = await pool.query('SELECT is_admin FROM usuarios WHERE id = $1', [req.userId]);
    const isAdmin = userRes.rows[0]?.is_admin === true;

    if (isAdmin) {
      const result = await pool.query(
        `SELECT COUNT(*)::int AS total
         FROM suporte_mensagens
         WHERE remetente_tipo = 'usuario' AND lida = FALSE`
      );
      return res.json({ unread: result.rows[0].total });
    }

    const result = await pool.query(
      `SELECT COUNT(*)::int AS total
       FROM suporte_mensagens m
       INNER JOIN suporte_chamados c ON c.id = m.chamado_id
       WHERE c.usuario_id = $1
         AND m.remetente_tipo = 'admin'
         AND m.lida = FALSE`,
      [req.userId]
    );
    return res.json({ unread: result.rows[0].total });
  } catch (error) {
    console.error('Erro ao buscar contagem de não lidas:', error);
    res.status(500).json({ error: 'Erro ao buscar notificações de suporte.' });
  }
};

// =========================
// ROTAS DO ADMIN (MANAGER)
// =========================

// Listar todos os chamados com dados do cliente
exports.listAllTicketsAdmin = async (req, res) => {
  try {
    const { status = 'todos', search = '' } = req.query;
    const params = [];
    const conditions = [];

    if (status && status !== 'todos') {
      params.push(status);
      conditions.push(`c.status = $${params.length}`);
    }

    if (search && search.trim()) {
      params.push(`%${search.trim()}%`);
      conditions.push(`(u.nome ILIKE $${params.length} OR u.email ILIKE $${params.length} OR c.assunto ILIKE $${params.length})`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const result = await pool.query(
      `SELECT
        c.*,
        u.nome AS usuario_nome,
        u.email AS usuario_email,
        u.whatsapp AS usuario_whatsapp,
        u.is_pro AS usuario_is_pro,
        u.is_trial AS usuario_is_trial,
        (
          SELECT COUNT(*)::int
          FROM suporte_mensagens m
          WHERE m.chamado_id = c.id
            AND m.remetente_tipo = 'usuario'
            AND m.lida = FALSE
        ) AS nao_lidas
       FROM suporte_chamados c
       INNER JOIN usuarios u ON u.id = c.usuario_id
       ${whereClause}
       ORDER BY
         CASE WHEN c.status = 'resolvido' THEN 1 ELSE 0 END ASC,
         COALESCE(c.ultima_mensagem_em, c.created_at) DESC`,
      params
    );

    res.json(result.rows);
  } catch (error) {
    console.error('Erro ao listar chamados (admin):', error);
    res.status(500).json({ error: 'Erro ao carregar chamados de suporte.' });
  }
};

// Buscar mensagens de um chamado no portal Manager (marca mensagens do usuário como lidas)
exports.getTicketMessagesAdmin = async (req, res) => {
  try {
    const { id } = req.params;
    const chamadoRes = await pool.query(
      `SELECT
        c.*,
        u.nome AS usuario_nome,
        u.email AS usuario_email,
        u.whatsapp AS usuario_whatsapp,
        u.is_pro AS usuario_is_pro,
        u.is_trial AS usuario_is_trial
       FROM suporte_chamados c
       INNER JOIN usuarios u ON u.id = c.usuario_id
       WHERE c.id = $1`,
      [id]
    );

    if (chamadoRes.rows.length === 0) {
      return res.status(404).json({ error: 'Chamado não encontrado.' });
    }

    await pool.query(
      `UPDATE suporte_mensagens
       SET lida = TRUE
       WHERE chamado_id = $1 AND remetente_tipo = 'usuario' AND lida = FALSE`,
      [id]
    );

    const msgsRes = await pool.query(
      `SELECT m.*, u.nome AS remetente_nome
       FROM suporte_mensagens m
       LEFT JOIN usuarios u ON u.id = m.remetente_id
       WHERE m.chamado_id = $1
       ORDER BY m.created_at ASC, m.id ASC`,
      [id]
    );

    res.json({
      chamado: chamadoRes.rows[0],
      mensagens: msgsRes.rows
    });
  } catch (error) {
    console.error('Erro ao buscar mensagens do chamado (admin):', error);
    res.status(500).json({ error: 'Erro ao carregar conversa.' });
  }
};

// Enviar resposta do admin em um chamado
exports.sendAdminReply = async (req, res) => {
  const client = await pool.connect();
  try {
    const { id } = req.params;
    const mensagemRaw = String(req.body.mensagem || '').trim();

    if (!mensagemRaw) {
      return res.status(400).json({ error: 'Digite uma resposta antes de enviar.' });
    }

    const chamadoRes = await client.query('SELECT * FROM suporte_chamados WHERE id = $1', [id]);
    if (chamadoRes.rows.length === 0) {
      return res.status(404).json({ error: 'Chamado não encontrado.' });
    }

    const novoStatus = chamadoRes.rows[0].status === 'aberto' ? 'em_atendimento' : chamadoRes.rows[0].status;

    await client.query('BEGIN');

    const msgRes = await client.query(
      `INSERT INTO suporte_mensagens (chamado_id, remetente_id, remetente_tipo, mensagem, lida)
       VALUES ($1, $2, 'admin', $3, FALSE)
       RETURNING *`,
      [id, req.userId, mensagemRaw]
    );

    await client.query(
      `UPDATE suporte_mensagens
       SET lida = TRUE
       WHERE chamado_id = $1 AND remetente_tipo = 'usuario' AND lida = FALSE`,
      [id]
    );

    const updatedChamado = await client.query(
      `UPDATE suporte_chamados
       SET ultima_mensagem = $1,
           ultima_mensagem_em = CURRENT_TIMESTAMP,
           status = $2,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $3
       RETURNING *`,
      [mensagemRaw.slice(0, 500), novoStatus, id]
    );

    await client.query('COMMIT');

    res.status(201).json({
      chamado: updatedChamado.rows[0],
      mensagem: msgRes.rows[0]
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Erro ao enviar resposta do admin:', error);
    res.status(500).json({ error: 'Erro ao enviar resposta.' });
  } finally {
    client.release();
  }
};

// Atualizar status de um chamado (aberto | em_atendimento | resolvido)
exports.updateTicketStatusAdmin = async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    if (!['aberto', 'em_atendimento', 'resolvido'].includes(status)) {
      return res.status(400).json({ error: 'Status inválido.' });
    }

    const result = await pool.query(
      `UPDATE suporte_chamados
       SET status = $1, updated_at = CURRENT_TIMESTAMP
       WHERE id = $2
       RETURNING *`,
      [status, id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Chamado não encontrado.' });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Erro ao atualizar status do chamado:', error);
    res.status(500).json({ error: 'Erro ao atualizar status.' });
  }
};
