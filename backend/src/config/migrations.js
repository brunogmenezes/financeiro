const pool = require('./database');

async function ensureOptionalColumns() {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS logs_envios (
        id SERIAL PRIMARY KEY,
        tipo VARCHAR(50) NOT NULL,
        destinatario VARCHAR(255) NOT NULL,
        assunto VARCHAR(255),
        mensagem TEXT NOT NULL,
        status VARCHAR(50) NOT NULL,
        erro TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    
    await pool.query(`
      CREATE TABLE IF NOT EXISTS lembretes (
        id SERIAL PRIMARY KEY,
        usuario_id INTEGER REFERENCES usuarios(id) ON DELETE CASCADE,
        titulo VARCHAR(150) NOT NULL,
        descricao TEXT,
        data_hora TIMESTAMP NOT NULL,
        recorrencia VARCHAR(50) NOT NULL,
        ultimo_envio TIMESTAMP,
        status VARCHAR(20) DEFAULT 'ativo',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await pool.query('ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS cor_tema VARCHAR(50) DEFAULT \'roxo\'');
    await pool.query('ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS whatsapp VARCHAR(30)');
    await pool.query('ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS evolution_instance_name VARCHAR(100)');
    await pool.query('ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS evolution_instance_token VARCHAR(255)');
    await pool.query('ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS is_pro BOOLEAN DEFAULT FALSE');
    await pool.query('ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS pro_expires_at TIMESTAMP');
    await pool.query('ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS is_trial BOOLEAN DEFAULT FALSE');
    await pool.query('ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS trial_used BOOLEAN DEFAULT FALSE');
    await pool.query('ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS reset_password_token VARCHAR(255)');
    await pool.query('ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS reset_password_expires TIMESTAMP');
    await pool.query('ALTER TABLE contas ADD COLUMN IF NOT EXISTS tipo VARCHAR(50) DEFAULT \'Conta Corrente\'');
    
    // Atualizar check constraint de tipo na tabela lancamentos para incluir 'estorno'
    const constraintResult = await pool.query(`
      SELECT conname
      FROM pg_constraint
      WHERE conrelid = 'lancamentos'::regclass AND contype = 'c';
    `);

    for (let row of constraintResult.rows) {
      if (row.conname.includes('tipo')) {
        await pool.query(`ALTER TABLE lancamentos DROP CONSTRAINT IF EXISTS ${row.conname}`);
      }
    }

    // Atualizar lançamentos de reembolso existentes se houver (sem a restrição temporariamente)
    await pool.query("UPDATE lancamentos SET tipo = 'estorno' WHERE tipo = 'reembolso'");

    await pool.query(`
      ALTER TABLE lancamentos 
      ADD CONSTRAINT lancamentos_tipo_check 
      CHECK (tipo IN ('entrada', 'saida', 'transferencia', 'neutro', 'pagamento_fatura', 'estorno'));
    `);
    
    console.log('✅ Migração de tipo estorno aplicada com sucesso na tabela lancamentos.');
    
    // Garantir coluna recorrente na tabela lancamentos
    await pool.query('ALTER TABLE lancamentos ADD COLUMN IF NOT EXISTS recorrente BOOLEAN DEFAULT false');
    console.log('✅ Migração de coluna recorrente aplicada com sucesso na tabela lancamentos.');

    // Garantir tabela de ativos de contas de investimento
    await pool.query(`
      CREATE TABLE IF NOT EXISTS investimentos_ativos (
        id SERIAL PRIMARY KEY,
        usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
        conta_id INTEGER NOT NULL REFERENCES contas(id) ON DELETE CASCADE,
        tipo_ativo VARCHAR(50) NOT NULL DEFAULT 'acao',
        ticker VARCHAR(30),
        nome VARCHAR(180) NOT NULL,
        quantidade NUMERIC(18, 6) NOT NULL DEFAULT 1,
        preco_medio NUMERIC(18, 6) NOT NULL DEFAULT 0,
        preco_atual NUMERIC(18, 6) NOT NULL DEFAULT 0,
        taxa_rentabilidade VARCHAR(100),
        data_compra DATE,
        data_vencimento DATE,
        observacoes TEXT,
        ultima_cotacao_em TIMESTAMP,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await pool.query('CREATE INDEX IF NOT EXISTS idx_investimentos_ativos_usuario_conta ON investimentos_ativos(usuario_id, conta_id)');
    console.log('✅ Migração da tabela investimentos_ativos aplicada com sucesso.');

    // Garantir tabela de histórico do chat com Consultor Financeiro IA
    await pool.query(`
      CREATE TABLE IF NOT EXISTS ia_chat_mensagens (
        id SERIAL PRIMARY KEY,
        usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
        role VARCHAR(20) NOT NULL CHECK (role IN ('user', 'assistant')),
        content TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await pool.query('CREATE INDEX IF NOT EXISTS idx_ia_chat_mensagens_usuario ON ia_chat_mensagens(usuario_id, id DESC)');
    console.log('✅ Migração da tabela ia_chat_mensagens aplicada com sucesso.');

    // Garantir tabelas de chat de suporte (usuário <-> administrativo)
    await pool.query(`
      CREATE TABLE IF NOT EXISTS suporte_chamados (
        id SERIAL PRIMARY KEY,
        usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
        assunto VARCHAR(180) NOT NULL DEFAULT 'Atendimento de Suporte',
        status VARCHAR(20) NOT NULL DEFAULT 'aberto' CHECK (status IN ('aberto', 'em_atendimento', 'resolvido')),
        ultima_mensagem TEXT,
        ultima_mensagem_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS suporte_mensagens (
        id SERIAL PRIMARY KEY,
        chamado_id INTEGER NOT NULL REFERENCES suporte_chamados(id) ON DELETE CASCADE,
        remetente_id INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
        remetente_tipo VARCHAR(20) NOT NULL CHECK (remetente_tipo IN ('usuario', 'admin')),
        mensagem TEXT NOT NULL,
        lida BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await pool.query('CREATE INDEX IF NOT EXISTS idx_suporte_chamados_usuario ON suporte_chamados(usuario_id, updated_at DESC)');
    await pool.query('CREATE INDEX IF NOT EXISTS idx_suporte_chamados_status ON suporte_chamados(status, updated_at DESC)');
    await pool.query('CREATE INDEX IF NOT EXISTS idx_suporte_mensagens_chamado ON suporte_mensagens(chamado_id, id ASC)');
    console.log('✅ Migração das tabelas de suporte aplicada com sucesso.');
  } catch (error) {
    console.error('Erro ao garantir colunas opcionais:', error.message);
  }
}

module.exports = { ensureOptionalColumns };

