const crypto = require('crypto');

/**
 * Normalizes a reference string for flexible matching (e.g. "H1 - R1" -> "H1R1").
 */
function normalizeCode(str) {
  return String(str || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

/**
 * Parses a numeric string that may use spaces or commas as thousands separators
 * or a comma as a decimal separator (e.g. "2 500,00" or "2,500.00" -> 2500).
 */
function parseZarNumber(raw) {
  if (!raw) return null;
  let cleaned = String(raw).trim().replace(/\s+/g, '');
  // If both comma and dot exist, comma is thousands separator
  if (cleaned.includes(',') && cleaned.includes('.')) {
    cleaned = cleaned.replace(/,/g, '');
  } else if (cleaned.includes(',')) {
    // Check if comma is decimal (2 digits after comma at end) or thousands
    const parts = cleaned.split(',');
    if (parts.length === 2 && parts[1].length === 2) {
      cleaned = `${parts[0]}.${parts[1]}`;
    } else {
      cleaned = cleaned.replace(/,/g, '');
    }
  }
  const value = Number(cleaned);
  return Number.isFinite(value) && value > 0 ? Number(value.toFixed(2)) : null;
}

/**
 * Extracts the payment amount in ZAR from email subject + text.
 * Carefully avoids picking "Avail bal" / "Available balance" / "Current balance" amounts.
 */
function extractPaymentAmount(subject = '', body = '') {
  const combined = `${subject}\n${body}`;

  // Remove balance phrases so we don't accidentally grab account balance
  const scrubbed = combined.replace(
    /(?:avail(?:able)?\s*bal(?:ance)?|current\s*bal(?:ance)?|new\s*bal(?:ance)?|balance\s*(?:is|:)?)\s*(?:of\s*)?(?:R|ZAR)?\s*[0-9][0-9,\s]*(?:[.,][0-9]{2})?/gi,
    ' '
  );

  // 1. High-priority patterns right next to payment keywords
  const priorityPatterns = [
    /(?:amount|paid|payment(?:\s+of)?|received(?:\s+of)?|credit(?:ed)?(?:\s+of)?|deposit(?:ed)?(?:\s+of)?|transfer(?:red)?(?:\s+of)?)\s*[:\-]?\s*(?:R|ZAR)\s*([0-9][0-9,\s]*(?:[.,][0-9]{2})?)/i,
    /(?:R|ZAR)\s*([0-9][0-9,\s]*(?:[.,][0-9]{2})?)\s*(?:paid|received|credited|deposited|transferred|has\s+been\s+paid|has\s+been\s+received)/i,
  ];

  for (const regex of priorityPatterns) {
    const match = scrubbed.match(regex);
    if (match) {
      const val = parseZarNumber(match[1]);
      if (val && val >= 50 && val <= 500000) return val;
    }
  }

  // 2. General ZAR currency pattern in subject first, then scrubbed body
  const currencyRegex = /\b(?:ZAR|R)\s*([0-9][0-9,\s]*(?:[.,][0-9]{2})?)\b/gi;
  const searchTargets = [subject, scrubbed];

  for (const target of searchTargets) {
    let m;
    currencyRegex.lastIndex = 0;
    while ((m = currencyRegex.exec(target)) !== null) {
      const val = parseZarNumber(m[1]);
      if (val && val >= 50 && val <= 500000) return val;
    }
  }

  return null;
}

/**
 * Extracts explicit reference string if labeled (e.g. "Ref: H1-R1", "Reference: APT-1").
 */
function extractLabeledReference(subject = '', body = '') {
  const combined = `${subject}\n${body}`;
  const patterns = [
    /(?:beneficiary\s+reference|my\s+reference|payment\s+reference|reference|ref\.?|narrative|description)\s*[:#\-]?\s*([A-Z0-9][A-Z0-9\-\/ _]{1,40})/i,
  ];
  for (const regex of patterns) {
    const match = combined.match(regex);
    if (match && match[1]) {
      // Stop at newline, period followed by space, or common trailing words
      const raw = match[1]
        .split(/[\r\n.,;()]/)[0]
        .replace(/\b(?:avail|bal|balance|on|date|from|account|acc|thank|thanks)\b.*$/i, '')
        .trim();
      if (raw.length >= 2) return raw;
    }
  }
  return '';
}

/**
 * Checks if a candidate token/code appears in text with clean word boundaries.
 * Supports letter+number codes like SD01, DN01, APT01 matching:
 *   SD01, SD-01, SD 01, SD1, SD-1 (without ever matching SD10 or SD11).
 */
function textContainsCode(text, code) {
  if (!text || !code) return false;
  const upperText = text.toUpperCase();
  const trimmedCode = code.trim().toUpperCase();
  if (!trimmedCode) return false;

  // Special handling for compact prefix+number codes like SD01, DN03, APT01
  const prefixNumMatch = trimmedCode.match(/^([A-Z]{2,6})[\s\-_]*0*([1-9][0-9]*)$/);
  if (prefixNumMatch) {
    const [, prefix, numNoLeadingZero] = prefixNumMatch;
    const escapedPrefix = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // Match optional separator and optional leading zero(s), with strict alphanumeric boundaries
    const regex = new RegExp(`(?<![A-Z0-9])${escapedPrefix}[\\s\\-_]*0*${numNoLeadingZero}(?![A-Z0-9])`, 'i');
    if (regex.test(upperText)) return true;
  }

  // Allow optional space or hyphen between separated parts
  const escapedParts = trimmedCode
    .split(/[\s\-_]+/)
    .filter(Boolean)
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));

  if (escapedParts.length === 0) return false;

  // Build boundary-safe regex (prevents SD01 matching SD010)
  const flexiblePattern = escapedParts.join('[\\s\\-_]*');
  const regex = new RegExp(`(?<![A-Z0-9])${flexiblePattern}(?![A-Z0-9])`, 'i');
  if (regex.test(upperText)) return true;

  // Also check compact normalized match if code has >= 4 alphanumeric chars
  const compactCode = normalizeCode(trimmedCode);
  if (compactCode.length >= 4) {
    const tokens = upperText.split(/[^A-Z0-9]+/).filter(Boolean);
    if (tokens.includes(compactCode)) return true;
  }

  return false;
}

/**
 * Attempts to match an email against the rooms list using referenceCode and referenceAliases.
 * Longest / most specific match wins (so H1-R10 beats H1-R1).
 */
function matchRoomByReference(rooms, subject = '', body = '', labeledRef = '') {
  const candidates = [];

  for (const room of rooms) {
    const codes = [room.referenceCode, ...(room.referenceAliases || [])].filter(Boolean);
    for (let i = 0; i < codes.length; i += 1) {
      const code = codes[i];
      const isPrimary = i === 0;
      const specificity = normalizeCode(code).length;

      // Priority 1: matches inside labeled reference field
      if (labeledRef && textContainsCode(labeledRef, code)) {
        candidates.push({ room, matchedCode: code, score: 1000 + (isPrimary ? 100 : 0) + specificity });
      }
      // Priority 2: matches inside subject
      else if (textContainsCode(subject, code)) {
        candidates.push({ room, matchedCode: code, score: 500 + (isPrimary ? 100 : 0) + specificity });
      }
      // Priority 3: matches anywhere in body
      else if (textContainsCode(body, code)) {
        candidates.push({ room, matchedCode: code, score: 200 + (isPrimary ? 100 : 0) + specificity });
      }
    }
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.score - a.score);
  return candidates[0];
}

/**
 * Determines whether an email is likely an incoming payment / rent notification.
 */
function looksLikePaymentEmail(from = '', subject = '', body = '') {
  const text = `${from}\n${subject}\n${body}`.toLowerCase();

  const positiveKeywords = [
    'payment',
    'paid to',
    'paid into',
    'received',
    'credit',
    'deposited',
    'eft',
    'proof of payment',
    'pop',
    'rent',
    'incontact',
    'notifyme',
    'capitec',
    'fnb',
    'absa',
    'nedbank',
    'standard bank',
    'tymebank',
    'discovery bank',
    'beneficiary reference',
    'transfer',
  ];

  // Filter out clear outgoing debit/purchase notifications unless "paid to" / "received" / "credit" is present
  const outgoingOnly = /\b(?:paid\s+from|debit\s+order|card\s+purchase|atm\s+withdrawal|pos\s+purchase)\b/i.test(text)
    && !/\b(?:paid\s+to|paid\s+into|received|credited|deposit)\b/i.test(text);

  if (outgoingOnly) return false;

  return positiveKeywords.some((kw) => text.includes(kw));
}

/**
 * Parses a single email object and matches it against rooms.
 */
function parsePaymentEmail(email, rooms) {
  const from = String(email.from || '');
  const to = String(email.to || '');
  const subject = String(email.subject || '');
  const body = String(email.body || email.text || '');
  const dateObj = email.date ? new Date(email.date) : new Date();
  const validDate = Number.isNaN(dateObj.getTime()) ? new Date() : dateObj;

  const detectedAmount = extractPaymentAmount(subject, body);
  const labeledRef = extractLabeledReference(subject, body);
  const match = matchRoomByReference(rooms, subject, body, labeledRef);
  const isPayment = looksLikePaymentEmail(from, subject, body) || Boolean(match && detectedAmount);

  const messageId = email.messageId
    ? String(email.messageId)
    : 'hash_' + crypto
        .createHash('sha1')
        .update(`${from}|${subject}|${validDate.toISOString().slice(0, 10)}|${detectedAmount || ''}|${labeledRef}`)
        .digest('hex')
        .slice(0, 16);

  const snippet = body.replace(/\s+/g, ' ').trim().slice(0, 260) || subject;
  const isoDate = validDate.toISOString().slice(0, 10);
  const billingMonth = isoDate.slice(0, 7);

  return {
    messageId,
    from,
    to,
    subject,
    date: validDate.toISOString(),
    isoDate,
    billingMonth,
    snippet,
    detectedAmount,
    detectedReference: match ? match.matchedCode : labeledRef,
    isPayment,
    matchedRoom: match ? match.room : null,
  };
}

/**
 * Processes an array of raw emails against the database, recording matched payments
 * and queuing unmatched payment emails for manual assignment.
 * Deduplicates by messageId so repeated syncs never double-record a payment.
 */
function ingestEmailsIntoDB(db, rawEmails, { forceIncludeAll = false, createId } = {}) {
  const existingMessageIds = new Set(db.emailLogs.map((e) => e.messageId));
  const summary = {
    scanned: rawEmails.length,
    skippedDuplicates: 0,
    ignoredNonPayment: 0,
    matchedPayments: 0,
    unmatchedQueued: 0,
    createdPayments: [],
    createdLogs: [],
  };

  for (const raw of rawEmails) {
    const parsed = parsePaymentEmail(raw, db.rooms);

    if (existingMessageIds.has(parsed.messageId)) {
      summary.skippedDuplicates += 1;
      continue;
    }

    if (!forceIncludeAll && (!parsed.isPayment || !parsed.detectedAmount)) {
      summary.ignoredNonPayment += 1;
      continue;
    }

    const logId = createId('elog');
    let paymentId = null;
    let status = 'unmatched';

    if (parsed.matchedRoom && parsed.detectedAmount) {
      paymentId = createId('pay');
      const payment = {
        id: paymentId,
        roomId: parsed.matchedRoom.id,
        amount: parsed.detectedAmount,
        date: parsed.isoDate,
        billingMonth: parsed.billingMonth,
        reference: parsed.detectedReference || parsed.matchedRoom.referenceCode,
        source: 'email',
        sender: parsed.from,
        emailSubject: parsed.subject,
        notes: `Auto-matched from email to ${db.settings.email.address} (Ref: ${parsed.detectedReference})`,
        createdAt: new Date().toISOString(),
      };
      db.payments.push(payment);
      summary.createdPayments.push(payment);
      summary.matchedPayments += 1;
      status = 'matched';
    } else if (parsed.detectedAmount) {
      summary.unmatchedQueued += 1;
      status = 'unmatched';
    } else {
      status = 'ignored';
    }

    const logEntry = {
      id: logId,
      messageId: parsed.messageId,
      from: parsed.from,
      to: parsed.to || db.settings.email.address,
      subject: parsed.subject,
      date: parsed.date,
      snippet: parsed.snippet,
      detectedAmount: parsed.detectedAmount,
      detectedReference: parsed.detectedReference || '',
      status,
      matchedRoomId: parsed.matchedRoom ? parsed.matchedRoom.id : null,
      paymentId,
      processedAt: new Date().toISOString(),
    };

    db.emailLogs.unshift(logEntry);
    summary.createdLogs.push(logEntry);
    existingMessageIds.add(parsed.messageId);
  }

  return summary;
}

module.exports = {
  normalizeCode,
  parseZarNumber,
  extractPaymentAmount,
  extractLabeledReference,
  matchRoomByReference,
  parsePaymentEmail,
  ingestEmailsIntoDB,
};
