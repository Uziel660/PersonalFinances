const { google } = require('googleapis');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const db = require('./database');

// -----------------------------------------------------------------------
// Helper Promise wrappers for sqlite3
// -----------------------------------------------------------------------
const dbAll = (sql, params = []) => new Promise((resolve, reject) => {
  db.all(sql, params, (err, rows) => err ? reject(err) : resolve(rows || []));
});

const dbGet = (sql, params = []) => new Promise((resolve, reject) => {
  db.get(sql, params, (err, row) => err ? reject(err) : resolve(row));
});

const dbRun = (sql, params = []) => new Promise((resolve, reject) => {
  db.run(sql, params, function(err) { err ? reject(err) : resolve(this); });
});

// -----------------------------------------------------------------------
// Configuration
// -----------------------------------------------------------------------
const GMAIL_POLL_INTERVAL = 30 * 60 * 1000; // Scraper runs every 30 minutes
const QUEUE_PROCESS_INTERVAL = 60 * 60 * 1000; // Gemini worker runs every 1 hour
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const GEMINI_RPM_LIMIT = 15;                // Free tier: 15 requests per minute
const GEMINI_RPM_WINDOW = 60 * 1000;        // 1 minute window
const MAX_RETRY_DELAY_MS = 15 * 60 * 1000;  // Max 15 minutes backoff

// -----------------------------------------------------------------------
// In-Memory LRU Cache (avoids repeated DB lookups for card/category)
// -----------------------------------------------------------------------
class LRUCache {
  constructor(maxSize = 128, ttlMs = 5 * 60 * 1000) {
    this.maxSize = maxSize;
    this.ttlMs = ttlMs;
    this.cache = new Map(); // key -> { value, expiresAt }
  }
  get(key) {
    const entry = this.cache.get(key);
    if (!entry) return undefined;
    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      return undefined;
    }
    // Move to end (most recently used)
    this.cache.delete(key);
    this.cache.set(key, entry);
    return entry.value;
  }
  set(key, value) {
    if (this.cache.size >= this.maxSize) {
      // Delete oldest (first entry)
      const firstKey = this.cache.keys().next().value;
      this.cache.delete(firstKey);
    }
    this.cache.set(key, { value, expiresAt: Date.now() + this.ttlMs });
  }
  clear() { this.cache.clear(); }
}

const cardCache = new LRUCache(64, 5 * 60 * 1000);   // 64 entries, 5min TTL
const categoryCache = new LRUCache(128, 5 * 60 * 1000); // 128 entries, 5min TTL

// -----------------------------------------------------------------------
// Bank Domain Whitelist (República Dominicana)
// Se usa para filtrar correos SOLO de bancos reales, mejorando eficiencia.
// -----------------------------------------------------------------------
const BANK_DOMAINS = [
  'banreservas.com',
  'bpd.com.do',
  'bhd.com.do',
  'qik.com.do',
  'scotiabank.com',
  'bancasantacruz.com.do',
  'promerica.com.do',
  'popular.com.do',
  'bancentral.gov.do',
  'lafise.com',
  'bancogeneral.com'
];

const BANK_DOMAIN_QUERY = BANK_DOMAINS.map(d => `from:(*@${d})`).join(' OR ');

// Core subject keywords for transaction alerts
const BANK_SUBJECT_KEYWORDS_GMAIL = [
  'subject:"Consumo"',
  'subject:"Transaccion"',
  'subject:"Transacción"',
  'subject:"Compra"',
  'subject:"Transferencia"',
  'subject:"Retiro"',
  'subject:"Pago"',
  'subject:"Factura"',
  'subject:"Recibo"',
  'subject:"Confirmación"',
  'subject:"Depósito"',
  'subject:"Comprobante"',
  'subject:"Prueba Finanzas"'
].join(' OR ');

// Indicators in the email body to validate passive alerts (non-whitelisted domains)
const MONEY_BODY_KEYWORDS = '("RD$" OR "DOP" OR "USD" OR "EUR" OR "tarjeta terminada" OR "monto")';

// Unified Query: Whitelisted Domains+Keywords OR (Keywords+MoneyBodyKeywords)
// Merges active+passive into ONE API call per Gmail integration. Dedup by message ID.
const GMAIL_UNIFIED_QUERY = `((${BANK_DOMAIN_QUERY}) AND (${BANK_SUBJECT_KEYWORDS_GMAIL})) OR ((${BANK_SUBJECT_KEYWORDS_GMAIL}) AND ${MONEY_BODY_KEYWORDS})`;

// Outlook / Graph API: KQL $search.
// IMPORTANT: Graph's $search KQL parser REJECTS unquoted operator terms. A bare
// "from:domain.com" or "subject:Consumo" yields 400 with
//   "Syntax error: character ':' is not valid at position N in '...'".
// Each KQL operator term MUST be wrapped in double quotes, e.g. "from:domain.com".
// Keep it as a SINGLE flat OR list — verified against Graph (returns messages OK).
function buildOutlookSearchQuery() {
  const domainParts = BANK_DOMAINS.map(d => `"from:${d}"`);
  const keywordParts = [
    'Consumo', 'Transaccion', 'Compra', 'Transferencia',
    'Retiro', 'Pago', 'Factura', 'Recibo', 'Confirmacion', 'Deposito', 'Comprobante'
  ].map(k => `"subject:${k}"`);

  // Single flat KQL OR expression, each term quoted — mails from any bank domain
  // OR with any transaction keyword in the subject. Graph parses this reliably.
  return [...domainParts, ...keywordParts].join(' OR ');
}

/**
 * Simple HTML-to-text converter for Outlook email bodies.
 * Strips scripts, styles, and tags, returning clean plain text.
 */
function htmlToText(html) {
  if (!html) return '';
  return html
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&[a-z]+;/g, ' ') // decode HTML entities simply
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * BankHarvester
 */
class BankHarvester {
  constructor() {
    if (GEMINI_API_KEY) {
      this.genai = new GoogleGenerativeAI(GEMINI_API_KEY);
      this.model = this.genai.getGenerativeModel({ model: 'gemini-2.5-flash' });
    }
    this.geminiCalls = []; // timestamps of recent Gemini calls
  }

  // =====================================================================
  // Lifecycle
  // =====================================================================

  async startPolling() {
    setInterval(() => this.discoverEmails(), GMAIL_POLL_INTERVAL);
    setInterval(() => this.processQueue(), QUEUE_PROCESS_INTERVAL);
    console.log('[BankHarvester] Polling started (discovery every 30m, Gemini worker every 1h)');
  }

  // =====================================================================
  // 1. Email Discovery (Polling)
  // =====================================================================

  async discoverEmails() {
    try {
      const integrations = await this.getActiveIntegrations();
      if (!integrations || !integrations.length) {
        console.log('[BankHarvester] No active email integrations found.');
        return 0;
      }

      let totalNew = 0;
      for (const integration of integrations) {
        totalNew += await this.pollIntegration(integration);
      }
      return totalNew;
    } catch (error) {
      console.error('[BankHarvester] Discovery error:', error.message);
      return 0;
    }
  }

  async getActiveIntegrations() {
    return await dbAll(
      `SELECT id, user_id, email_address, refresh_token, provider
       FROM email_integrations
       WHERE status = 'active' AND refresh_token IS NOT NULL`
    );
  }

  async pollIntegration(integration) {
    if (integration.provider === 'outlook') {
      return this.pollOutlook(integration);
    }
    return this.pollGmail(integration);
  }

  async pollGmail(integration) {
    try {
      const gmail = this.createGmailClient(integration.refresh_token);

      // Single unified query (was 2 parallel queries before optimization)
      const res = await gmail.users.messages.list({
        userId: 'me',
        q: `(${GMAIL_UNIFIED_QUERY}) newer_than:1d`,
        maxResults: 50
      });

      const messages = res.data.messages || [];

      let newCount = 0;

      for (const msg of messages) {
        // Single query to check both queue + processed_emails (was 2 queries)
        const seen = await dbAll(
          `SELECT message_id FROM harvest_queue WHERE integration_id = ? AND message_id = ?
           UNION ALL
           SELECT message_id FROM processed_emails WHERE message_id = ?`,
          [integration.id, msg.id, msg.id]
        );
        if (seen.length === 0) {
          await this.enqueue(integration.id, msg.id);
          newCount++;
        }
      }

      if (newCount > 0) {
        console.log(`[BankHarvester] ${newCount} new bank emails queued for ${integration.email_address}`);
      } else {
        console.log(`[BankHarvester] Poll completed for ${integration.email_address}: 0 new matching emails found.`);
      }
      return newCount;
    } catch (error) {
      console.error(`[BankHarvester] Poll failed for ${integration.email_address}:`, error.message);
      if (error.code === 401 || error.code === 403) {
        await dbRun(
          'UPDATE email_integrations SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
          ['error', integration.id]
        );
      }
      throw error;
    }
  }

  createGmailClient(refreshToken) {
    const oauth2Client = new google.auth.OAuth2(
      process.env.GOOGLE_CLIENT_ID,
      process.env.GOOGLE_CLIENT_SECRET,
      process.env.GOOGLE_REDIRECT_URI
    );
    oauth2Client.setCredentials({ refresh_token: refreshToken });
    return google.gmail({ version: 'v1', auth: oauth2Client });
  }

  // =====================================================================
  // Outlook / Microsoft Graph Polling
  // =====================================================================

  async pollOutlook(integration) {
    try {
      const accessToken = await this.refreshOutlookToken(integration.refresh_token);
      const searchQuery = buildOutlookSearchQuery();

      const res = await fetch(
        `https://graph.microsoft.com/v1.0/me/messages?$search=${encodeURIComponent(searchQuery)}&$top=50&$select=id,subject,receivedDateTime`,
        {
          headers: {
            Authorization: `Bearer ${accessToken}`,
            ConsistencyLevel: 'eventual',
          },
        }
      );
      if (!res.ok) {
        let detail = '';
        try { const body = await res.json(); detail = body?.error?.message || JSON.stringify(body); } catch { try { detail = await res.text(); } catch {} }
        throw new Error(`Graph API error: ${res.status} ${res.statusText}${detail ? ` — ${detail}` : ''}`);
      }
      const data = await res.json();
      const messages = data.value || [];

      let newCount = 0;

      for (const msg of messages) {
        // Single query to check both queue + processed_emails (was 2 queries)
        const seen = await dbAll(
          `SELECT message_id FROM harvest_queue WHERE integration_id = ? AND message_id = ?
           UNION ALL
           SELECT message_id FROM processed_emails WHERE message_id = ?`,
          [integration.id, msg.id, msg.id]
        );
        if (seen.length === 0) {
          await this.enqueue(integration.id, msg.id);
          newCount++;
        }
      }

      if (newCount > 0) {
        console.log(`[BankHarvester] ${newCount} new Outlook bank emails queued for ${integration.email_address}`);
      } else {
        console.log(`[BankHarvester] Outlook poll completed for ${integration.email_address}: 0 new matching emails found.`);
      }
      return newCount;
    } catch (error) {
      console.error(`[BankHarvester] Outlook poll failed for ${integration.email_address}:`, error.message);
      // Don't mark as error on network blips, only on auth failures
      if (error.message?.includes('401') || error.message?.includes('403') || error.message?.includes('InvalidAuthenticationToken')) {
        await dbRun(
          'UPDATE email_integrations SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
          ['error', integration.id]
        );
      }
      throw error;
    }
  }

  /**
   * Refreshes an Outlook/Microsoft access token using MSAL.
   * Returns a fresh access_token string.
   */
  async refreshOutlookToken(refreshToken) {
    const msal = require('@azure/msal-node');

    const msalConfig = {
      auth: {
        clientId: process.env.MICROSOFT_CLIENT_ID,
        authority: `https://login.microsoftonline.com/${process.env.MICROSOFT_TENANT_ID || 'common'}`,
        clientSecret: process.env.MICROSOFT_CLIENT_SECRET,
      },
    };

    const pca = new msal.ConfidentialClientApplication(msalConfig);

    const tokenRequest = {
      refreshToken,
      scopes: ['User.Read', 'Mail.Read', 'offline_access'],
    };

    const response = await pca.acquireTokenByRefreshToken(tokenRequest);
    return response.accessToken;
  }

  /**
   * Fetches and extracts plain text content from an Outlook email via Graph API.
   * Strips HTML to save AI tokens and maintain consistency with Gmail processing.
   */
  async getOutlookEmailContent(refreshToken, messageId) {
    const accessToken = await this.refreshOutlookToken(refreshToken);

    const res = await fetch(
      `https://graph.microsoft.com/v1.0/me/messages/${messageId}?$select=id,body`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );

    if (!res.ok) {
      throw new Error(`Graph API error fetching message: ${res.status}`);
    }

    const data = await res.json();
    const body = data.body || {};
    const contentType = body.contentType; // 'text' or 'html'
    const content = body.content || '';

    if (contentType === 'html') {
      return htmlToText(content);
    }

    return content;
  }

  // =====================================================================
  // 2. SQLite Queue
  // =====================================================================

  async enqueue(integrationId, messageId) {
    await dbRun(
      `INSERT INTO harvest_queue (integration_id, message_id, status)
       VALUES (?, ?, 'pending')`,
      [integrationId, messageId]
    );
  }

  // =====================================================================
  // 3. Queue Worker
  // =====================================================================

  async processQueue() {
    let items = await this.getPendingItems();
    while (items && items.length > 0) {
      for (const item of items) {
        await this.processQueueItem(item);
      }
      items = await this.getPendingItems();
    }
  }

  async getPendingItems() {
    return await dbAll(
      `SELECT q.id, q.integration_id, q.message_id, q.retry_count,
              i.refresh_token, i.email_address, i.user_id, i.provider
       FROM harvest_queue q
       INNER JOIN email_integrations i ON i.id = q.integration_id
       WHERE q.status = 'pending'
          OR (q.status = 'failed' AND q.next_retry_at <= datetime('now'))
       ORDER BY q.created_at ASC
       LIMIT 10`
    );
  }

  async processQueueItem(item) {
    await this.markProcessing(item.id);

    try {
      const content = item.provider === 'outlook'
        ? await this.getOutlookEmailContent(item.refresh_token, item.message_id)
        : await this.getEmailContent(item.refresh_token, item.message_id);
      const data = await this.extractWithGemini(content, item.user_id);
      await this.saveTransaction(item, data);
      await this.markCompleted(item.id);
      console.log(`[BankHarvester] Processed ${item.message_id} for ${item.email_address}`);
    } catch (error) {
      await this.handleItemError(item, error);
    }
  }

  async markProcessing(queueId) {
    await dbRun("UPDATE harvest_queue SET status = 'processing' WHERE id = ?", [queueId]);
  }

  async markCompleted(queueId) {
    await dbRun("UPDATE harvest_queue SET status = 'completed' WHERE id = ?", [queueId]);
    await dbRun(
      'INSERT OR IGNORE INTO processed_emails (message_id) VALUES ((SELECT message_id FROM harvest_queue WHERE id = ?))',
      [queueId]
    );
  }

  // =====================================================================
  // 4. Error Handling
  // =====================================================================

  async handleItemError(item, error) {
    const isRateLimit = error.status === 429 || error.message?.includes('429');
    const newRetryCount = item.retry_count + 1;
    const delayMs = isRateLimit
      ? 60 * 1000
      : Math.min(60 * 1000 * Math.pow(2, newRetryCount - 1), MAX_RETRY_DELAY_MS);
    const nextRetryAt = new Date(Date.now() + delayMs).toISOString();

    await dbRun(
      `UPDATE harvest_queue
       SET status = 'failed', retry_count = ?, next_retry_at = ?, error_message = ?
       WHERE id = ?`,
      [newRetryCount, nextRetryAt, error.message || String(error), item.id]
    );

    console.log(
      `[BankHarvester] Failed ${item.message_id} (retry ${newRetryCount}, next: ${nextRetryAt}): ${error.message}`
    );
  }

  // =====================================================================
  // 5. Gmail Content Fetching
  // =====================================================================

  async getEmailContent(refreshToken, messageId) {
    const gmail = this.createGmailClient(refreshToken);
    const res = await gmail.users.messages.get({
      userId: 'me',
      id: messageId,
      format: 'full'
    });

    const payload = res.data.payload;
    let content = '';

    if (payload.parts) {
      for (const part of payload.parts) {
        if (part.mimeType === 'text/plain' && part.body?.data) {
          const buffer = Buffer.from(part.body.data, 'base64');
          content += buffer.toString('utf-8');
        }
      }
    } else if (payload.body?.data) {
      const buffer = Buffer.from(payload.body.data, 'base64');
      content = buffer.toString('utf-8');
    }

    return content;
  }

  // =====================================================================
  // 6. Multi-Bank Pattern Extractor (Gemini AI + Advanced Regex Fallback)
  // =====================================================================

  canCallGemini() {
    if (!GEMINI_API_KEY || !this.model) return false;
    const now = Date.now();
    this.geminiCalls = this.geminiCalls.filter(t => now - t < GEMINI_RPM_WINDOW);
    return this.geminiCalls.length < GEMINI_RPM_LIMIT;
  }

  recordGeminiCall() {
    this.geminiCalls.push(Date.now());
  }

  async getCategoriesForPrompt(userId) {
    try {
      const rows = await dbAll(
        `SELECT id, name, type FROM categories WHERE (user_id = ? OR user_id IS NULL) ORDER BY name ASC`,
        [userId]
      );
      if (rows && rows.length > 0) {
        return rows.map(c => `${c.name} (${c.type === 'income' ? 'ingreso' : 'gasto'})`).join(', ');
      }
    } catch (e) {
      console.warn('[BankHarvester] Error fetching categories for prompt:', e.message);
    }
    return 'Alimentación, Transporte, Vivienda, Entretenimiento, Salud, Salario, Freelance, Inversiones, Ahorro, Servicios';
  }

  async extractWithGemini(content, userId) {
    const dynamicCategories = await this.getCategoriesForPrompt(userId);
    const nvidiaKey = process.env.NVIDIA_API_KEY;
    if (nvidiaKey && nvidiaKey !== 'tu_api_key_aqui') {
      try {
        const model = process.env.NVIDIA_MODEL || 'meta/llama-3.1-8b-instruct';
        const prompt = `Extract banking transaction data from this alert email (banks: Qik, Santa Cruz, Scotiabank, BHD, Banreservas, Popular, etc.) and return ONLY valid JSON.
Schema: {"amount": number, "type": "income"|"expense", "description": string, "date": "YYYY-MM-DD", "last_4_digits": string, "category": string, "new_category_name": string}
Rules:
- amount: numeric value only (no currency symbols or commas)
- type: 'expense' for purchases/debits/withdrawals/outgoing transfers, 'income' for deposits/credits/incoming transfers
- description: merchant name (e.g. Uber Eats, PriceSmart, Farmacia Los Hidalgos, Spotify, Altice, IKEA) or beneficiary/ATM name
- date: ISO date format YYYY-MM-DD
- last_4_digits: last 4 digits of the card or account used
- STRICT CATEGORY RULES:
  1. Evaluate existing categories: [ ${dynamicCategories} ].
     If the transaction fits into ANY existing category, you MUST select that exact category name in "category".
  2. ONLY AND STRICTLY if the transaction CANNOT reasonably fit into ANY existing category, set "category": null and provide a short new category name in "new_category_name" (e.g. "Mascotas", "Educación").
Email content: ${content.slice(0, 4000)}`;

        const nvRes = await fetch('https://integrate.api.nvidia.com/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Authorization': 'Bearer ' + nvidiaKey,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            model: model,
            messages: [{ role: 'user', content: prompt }],
            response_format: { type: 'json_object' },
            temperature: 0.1
          })
        });

        if (nvRes.ok) {
          const nvData = await nvRes.json();
          const jsonStr = nvData.choices?.[0]?.message?.content;
          if (jsonStr) {
            this.recordGeminiCall();
            return JSON.parse(jsonStr);
          }
        }
      } catch (err) {
        console.warn('[BankHarvester] NVIDIA API extraction failed, trying fallback:', err.message);
      }
    }

    if (this.canCallGemini()) {
      try {
        const prompt = `
          Extract banking transaction data from this alert email (banks: Qik, Santa Cruz, Scotiabank, BHD, Banreservas, Popular, etc.) and return ONLY valid JSON.
          Schema: { amount: number, type: 'income'|'expense', description: string, date: 'YYYY-MM-DD', last_4_digits: string, category: string, new_category_name: string }
          Rules:
            - amount: numeric value only (no currency symbols or commas)
            - type: 'expense' for purchases/debits/withdrawals/outgoing transfers, 'income' for deposits/credits/incoming transfers
            - description: merchant name (e.g. Uber Eats, PriceSmart, Farmacia Los Hidalgos, Spotify, Altice, IKEA) or beneficiary/ATM name
            - date: ISO date format YYYY-MM-DD
            - last_4_digits: last 4 digits of the card or account used
            - STRICT CATEGORY RULES:
              1. Evaluate existing categories: [ ${dynamicCategories} ].
                 If the transaction fits into ANY existing category, you MUST select that exact category name in "category".
              2. ONLY AND STRICTLY if the transaction CANNOT reasonably fit into ANY existing category, set "category": null and provide a short new category name in "new_category_name".
          Email content: ${content.slice(0, 4000)}
        `;

        const result = await this.model.generateContent(prompt);
        this.recordGeminiCall();

        const responseText = result.response.text();
        const jsonMatch = responseText.match(/```json\s*([\s\S]*?)\s*```/) ||
                          responseText.match(/\{[\s\S]*\}/);
        const jsonStr = jsonMatch ? jsonMatch[1] || jsonMatch[0] : responseText;
        return JSON.parse(jsonStr);
      } catch (err) {
        console.warn('[BankHarvester] Gemini API failed, using multi-bank pattern parser fallback:', err.message);
      }
    }

    // Advanced Multi-Bank Regex Pattern Extractor based on RD bank dataset
    return this.extractWithBankPatterns(content);
  }

  extractWithBankPatterns(content) {
    // 1. Extract Amount (Highly Generic)
    // Matches RD$ 500, USD 20, $ 10.50, DOP 1,000.00, EUR 15.00
    const amountMatch = content.match(/(?:RD\$|DOP|USD|EUR|\$|€)\s*([\d,]+(?:\.\d{1,2})?)/i) ||
                        content.match(/(?:monto|total|pagaste|cantidad|valor)[\s\S]{0,20}?(?:RD\$|DOP|USD|EUR|\$|€)?\s*([\d,]+(?:\.\d{1,2})?)/i);
    let amount = 0;
    if (amountMatch && amountMatch[1]) {
      const raw = amountMatch[1].replace(/,/g, '');
      amount = parseFloat(raw) || 0;
    }

    // 2. Extract Merchant / Beneficiary / Description (Highly Generic)
    let description = 'Transacción Web/Bancaria';
    const descMatch = content.match(/(?:comercio|establecimiento|lugar|beneficiario|destino|enviado a|pagado a|descripción|concepto|merchant|¿dónde compraste\?|le enviaste a)\s*[:\-]?\s*([^\n\r<]+)/i);
    if (descMatch) {
      description = descMatch[1].replace(/<[^>]+>/g, '').trim();
    }

    // 3. Extract Card / Account Last 4 Digits
    let last_4_digits = '';
    const cardMatch = content.match(/(?:tarjeta|cuenta|producto|acct)[\s\S]{0,40}?(?:\*|terminad[ao] en|x|-)\s*(\d{4})/i) ||
                      content.match(/(?:\*|x|-){3,4}\s*(\d{4})/i);
    if (cardMatch) {
      last_4_digits = cardMatch[1];
    }

    // 4. Transaction Type (Expense vs Income)
    const isIncome = /depósito|sueldo|ingreso|crédito|recibiste|transferencia recibida|abono/i.test(content);
    const type = isIncome ? 'income' : 'expense';

    // 5. Extract Date
    const dateMatch = content.match(/(\d{4})[-/](\d{2})[-/](\d{2})/) || content.match(/(\d{2})[-/](\d{2})[-/](\d{4})/);
    let date = new Date().toISOString().split('T')[0];
    if (dateMatch) {
      if (dateMatch[1].length === 4) {
        // YYYY-MM-DD
        date = `${dateMatch[1]}-${dateMatch[2]}-${dateMatch[3]}`;
      } else {
        // DD-MM-YYYY or DD/MM/YYYY
        date = `${dateMatch[3]}-${dateMatch[2]}-${dateMatch[1]}`;
      }
    }

    // 6. Automatic Category Categorization
    let category = 'Otros';
    const lowerDesc = description.toLowerCase();
    if (lowerDesc.includes('farmacia') || lowerDesc.includes('hidalgos') || lowerDesc.includes('salud') || lowerDesc.includes('medico') || lowerDesc.includes('hospital')) {
      category = 'Salud';
    } else if (lowerDesc.includes('uber') || lowerDesc.includes('transport') || lowerDesc.includes('taxi') || lowerDesc.includes('didi') || lowerDesc.includes('pedidosya')) {
      category = 'Transporte';
    } else if (lowerDesc.includes('spotify') || lowerDesc.includes('netflix') || lowerDesc.includes('ikea') || lowerDesc.includes('cine') || lowerDesc.includes('juego') || lowerDesc.includes('steam')) {
      category = 'Entretenimiento';
    } else if (lowerDesc.includes('supermercado') || lowerDesc.includes('pricesmart') || lowerDesc.includes('nacional') || lowerDesc.includes('bravo') || lowerDesc.includes('eats') || lowerDesc.includes('food') || lowerDesc.includes('restaurante') || lowerDesc.includes('sirena')) {
      category = 'Alimentación';
    } else if (lowerDesc.includes('amazon') || lowerDesc.includes('ebay') || lowerDesc.includes('mercado libre')) {
      category = 'Otros';
    }

    return {
      amount,
      type,
      description: description.substring(0, 100), // Safety limit
      date,
      last_4_digits,
      category
    };
  }

  // =====================================================================
  // 7. Transaction Persistence
  // =====================================================================

  async saveTransaction(item, data) {
    const card = await this.findCard(data.last_4_digits, item.user_id);
    const cardId = card ? card.id : null;

    let category = await this.resolveCategory(data.category, item.user_id);

    // Si no encajó en ninguna existente y la IA propuso una nueva categoría
    if (!category && data.new_category_name) {
      try {
        const newCatName = String(data.new_category_name).trim();
        const txType = data.type === 'income' ? 'income' : 'expense';
        const res = await dbRun(
          `INSERT INTO categories (name, type, user_id) VALUES (?, ?, ?)`,
          [newCatName, txType, item.user_id]
        );
        category = { id: res.lastID };
        console.log(`[BankHarvester] Created new dynamic category "${newCatName}" (ID ${res.lastID}) for user ${item.user_id}`);
      } catch (catCreateErr) {
        console.error('[BankHarvester] Error creating dynamic category:', catCreateErr.message);
      }
    }
    if (!category) {
      // Deterministic fallback: pick a sensible default category of the matching
      // type, preferring global (seed) categories and a stable order. Previously
      // this used a bare `LIMIT 1` with no ORDER BY, so SQLite's planner picked an
      // arbitrary row (often a user-created junk category via a user_id index) and
      // every unmatched transaction landed there — e.g. in a "random chars" test
      // category. Use 'Servicios' (expense) / 'Salario' (income) when available.
      const txType = data.type === 'income' ? 'income' : 'expense';
      const defaultName = txType === 'income' ? 'Salario' : 'Otros';
      category = await dbGet(
        `SELECT id FROM categories
         WHERE (user_id = ? OR user_id IS NULL)
           AND type = ?
           AND lower(
             replace(replace(replace(replace(replace(replace(name,
               'á','a'),'é','e'),'í','i'),'ó','o'),'ú','u'),'ñ','n')
           ) = lower(?)
         ORDER BY (user_id IS NOT NULL), id
         LIMIT 1`,
        [item.user_id, txType, defaultName]
      );
      if (!category) {
        // Last resort: any category of the matching type, deterministic order.
        category = await dbGet(
          `SELECT id FROM categories
           WHERE (user_id = ? OR user_id IS NULL) AND type = ?
           ORDER BY (user_id IS NOT NULL), id
           LIMIT 1`,
          [item.user_id, txType]
        );
      }
      if (category) {
        console.warn(`[BankHarvester] Category '${data.category}' not found; assigned deterministic default (id=${category.id}).`);
      }
    }
    if (!category) {
      console.error(`[BankHarvester] Category not found and no default category available.`);
      return;
    }

    const amountCents = Math.round(Math.abs(data.amount || 0) * 100);
    if (amountCents === 0) return;

    await dbRun(
      `INSERT INTO transactions
       (card_id, amount, type, category_id, description, date, email_id, user_id, tags)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ia')`,
      [
        cardId,
        amountCents,
        data.type || 'expense',
        category.id,
        data.description || 'Transacción Bancaria',
        data.date || new Date().toISOString().split('T')[0],
        item.message_id,
        item.user_id
      ]
    );

    console.log(`[BankHarvester] Transaction saved successfully for user ${item.user_id}: ${data.description} (${amountCents / 100})`);
  }

  async findCard(last4, userId) {
    if (!last4) return null;
    const cacheKey = `card:${userId}:${last4}`;
    const cached = cardCache.get(cacheKey);
    if (cached !== undefined) return cached;
    const row = await dbGet('SELECT id FROM bank_cards WHERE last_4_digits = ? AND user_id = ?', [last4, userId]);
    cardCache.set(cacheKey, row);
    return row;
  }

  // Normalize a category name: lowercase, strip Spanish accents so that
  // 'Alimentación' (from Gemini/pattern list) matches 'Alimentacion', and
  // trim surrounding whitespace/quotes that models sometimes add.
  static normCategoryName(name) {
    if (!name) return '';
    return String(name)
      .normalize('NFD').replace(/[̀-ͯ]/g, '') // strip accents
      .toLowerCase()
      .replace(/^["'\s]+|["'\s]+$/g, '')
      .trim();
  }

  async resolveCategory(name, userId) {
    if (!name) return null;
    const cacheKey = `cat:${userId}:${name.toLowerCase()}`;
    const cached = categoryCache.get(cacheKey);
    if (cached !== undefined) return cached;

    // 1) Exact, case-insensitive match.
    let row = await dbGet(
      `SELECT id FROM categories
       WHERE (user_id = ? OR user_id IS NULL)
         AND lower(name) = lower(?)
       LIMIT 1`,
      [userId, name]
    );

    // 2) Fuzzy match: accent-insensitive equality, then substring containment
    //    in both directions. Lets 'Alimentación' / 'Alimentacion' resolve to the
    //    real category even if stored slightly differently.
    if (!row) {
      const norm = BankHarvester.normCategoryName(name);
      if (norm) {
        row = await dbGet(
          `SELECT id FROM categories
           WHERE (user_id = ? OR user_id IS NULL)
             AND lower(
               replace(replace(replace(replace(replace(replace(name,
                 'á','a'),'é','e'),'í','i'),'ó','o'),'ú','u'),'ñ','n')
             ) = ?
           LIMIT 1`,
          [userId, norm]
        );
        if (!row) {
          row = await dbGet(
            `SELECT id FROM categories
             WHERE (user_id = ? OR user_id IS NULL)
               AND ? LIKE '%' || lower(
                 replace(replace(replace(replace(replace(replace(name,
                   'á','a'),'é','e'),'í','i'),'ó','o'),'ú','u'),'ñ','n')
                 ) || '%'
             LIMIT 1`,
            [userId, norm]
          );
        }
      }
    }

    categoryCache.set(cacheKey, row);
    return row;
  }

}

module.exports = BankHarvester;
