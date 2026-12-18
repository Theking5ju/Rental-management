const { ImapFlow } = require('imapflow');
const { simpleParser } = require('mailparser');
const { ingestEmailsIntoDB } = require('./emailParser');
const { createId } = require('./db');

function buildImapClient(emailConfig) {
  return new ImapFlow({
    host: emailConfig.imapHost || 'imap.gmail.com',
    port: Number(emailConfig.imapPort || 993),
    secure: true,
    auth: {
      user: emailConfig.address,
      pass: emailConfig.appPassword,
    },
    logger: false,
  });
}

/**
 * Tests IMAP credentials against Gmail without modifying any emails.
 */
async function testImapConnection(emailConfig) {
  if (!emailConfig.address || !emailConfig.appPassword) {
    throw new Error('Please enter both the Gmail address and a 16-character Gmail App Password.');
  }

  const client = buildImapClient(emailConfig);
  try {
    await client.connect();
    const mailbox = await client.mailboxOpen(emailConfig.folder || 'INBOX', { readOnly: true });
    const count = mailbox.exists || 0;
    await client.logout();
    return {
      ok: true,
      message: `Connected to ${emailConfig.address} (${count} messages in ${emailConfig.folder || 'INBOX'}).`,
      messageCount: count,
    };
  } catch (err) {
    try {
      await client.logout();
    } catch (_) {
      // ignore
    }
    throw new Error(formatImapError(err));
  }
}

/**
 * Fetches recent emails from Gmail via IMAP (read-only), parses payment notifications,
 * matches references to rooms, and updates the DB.
 */
async function syncGmailInbox(db) {
  const emailConfig = db.settings.email;
  if (!emailConfig.address || !emailConfig.appPassword) {
    throw new Error(
      `Gmail App Password is not configured yet for ${emailConfig.address || 'your email'}. Go to Settings to add your Gmail App Password, or use the Email Simulator / Paste Email tool below.`
    );
  }

  const client = buildImapClient(emailConfig);
  const fetchedEmails = [];

  try {
    await client.connect();
    const lock = await client.getMailboxLock(emailConfig.folder || 'INBOX', { readOnly: true });
    try {
      const lookbackDays = Math.max(1, Math.min(365, Number(emailConfig.lookbackDays || 45)));
      const sinceDate = new Date(Date.now() - lookbackDays * 24 * 60 * 60 * 1000);

      // Search messages received since lookback date
      const uids = await client.search({ since: sinceDate }, { uid: true });
      const recentUids = uids.slice(-150); // cap per sync to keep it fast

      if (recentUids.length > 0) {
        for await (const msg of client.fetch(recentUids, { envelope: true, source: true }, { uid: true })) {
          try {
            const parsed = await simpleParser(msg.source);
            fetchedEmails.push({
              messageId: parsed.messageId || `imap_uid_${msg.uid}`,
              from: parsed.from ? parsed.from.text : '',
              to: parsed.to ? parsed.to.text : emailConfig.address,
              subject: parsed.subject || '',
              date: parsed.date ? parsed.date.toISOString() : new Date().toISOString(),
              body: parsed.text || (parsed.html ? String(parsed.html).replace(/<[^>]+>/g, ' ') : ''),
            });
          } catch (_) {
            // Skip malformed MIME message
          }
        }
      }
    } finally {
      lock.release();
    }
    await client.logout();
  } catch (err) {
    try {
      await client.logout();
    } catch (_) {
      // ignore
    }
    const friendly = formatImapError(err);
    db.settings.email.lastSyncAt = new Date().toISOString();
    db.settings.email.lastSyncStatus = `Error: ${friendly}`;
    throw new Error(friendly);
  }

  const result = ingestEmailsIntoDB(db, fetchedEmails, {
    forceIncludeAll: false,
    createId,
  });

  db.settings.email.lastSyncAt = new Date().toISOString();
  db.settings.email.lastSyncStatus = `Synced ${result.scanned} email(s): ${result.matchedPayments} new payment(s) matched, ${result.unmatchedQueued} need review.`;

  return result;
}

function formatImapError(err) {
  const msg = String(err && err.message ? err.message : err);
  if (/invalid credentials|authentication failed|application-specific password/i.test(msg)) {
    return 'Gmail rejected the login. Make sure 2-Step Verification is ON for zvarivadzat@gmail.com and you are using a 16-character Gmail App Password (not your regular Gmail password).';
  }
  if (/ENOTFOUND|ETIMEDOUT|ECONNREFUSED/i.test(msg)) {
    return 'Could not reach imap.gmail.com. Check your internet connection or firewall.';
  }
  return msg;
}

module.exports = {
  testImapConnection,
  syncGmailInbox,
};
