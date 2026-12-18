const express = require('express');
const path = require('path');
const {
  readDB,
  writeDB,
  createBackup,
  resetToSeedData,
  createId,
  getCurrentMonth,
} = require('./src/db');
const {
  ensureMonthlyRecordsUpTo,
  getAvailableMonths,
  computeRoomSummary,
  computePropertySummary,
  computeDashboardSummary,
} = require('./src/billing');
const { parsePaymentEmail, ingestEmailsIntoDB } = require('./src/emailParser');
const { testImapConnection, syncGmailInbox } = require('./src/gmailSync');

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// Helper to load DB and ensure monthly billing records exist up to the requested month
function loadSyncedDB(targetMonth = getCurrentMonth()) {
  const db = readDB();
  const changed = ensureMonthlyRecordsUpTo(db, targetMonth);
  if (changed) writeDB(db);
  return db;
}

// Sanitize settings before sending to client (mask appPassword)
function publicSettings(settings) {
  return {
    ...settings,
    email: {
      ...settings.email,
      hasAppPassword: Boolean(settings.email.appPassword),
      appPassword: settings.email.appPassword ? '••••••••••••••••' : '',
    },
  };
}

// ===================== DASHBOARD & SUMMARY =====================

app.get('/api/dashboard', (req, res) => {
  const month = req.query.month || getCurrentMonth();
  const db = loadSyncedDB(month);
  const summary = computeDashboardSummary(db, month);
  res.json({
    ...summary,
    settings: publicSettings(db.settings),
  });
});

// ===================== PROPERTIES =====================

app.get('/api/properties', (req, res) => {
  const month = req.query.month || getCurrentMonth();
  const db = loadSyncedDB(month);
  const properties = db.properties.map((p) => computePropertySummary(db, p, month));
  res.json({
    selectedMonth: month,
    availableMonths: getAvailableMonths(db),
    properties,
  });
});

app.get('/api/properties/:id', (req, res) => {
  const month = req.query.month || getCurrentMonth();
  const db = loadSyncedDB(month);
  const property = db.properties.find((p) => p.id === req.params.id);
  if (!property) return res.status(404).json({ error: 'Property not found' });

  res.json({
    selectedMonth: month,
    availableMonths: getAvailableMonths(db),
    property: computePropertySummary(db, property, month),
    emailAddress: db.settings.email.address,
  });
});

function derivePropertyPrefix(property, existingRooms = []) {
  // Reuse the letter prefix of existing room codes if present (e.g. SD01 -> SD, DN01 -> DN, APT01 -> APT)
  for (const r of existingRooms) {
    const m = String(r.referenceCode || '').toUpperCase().match(/^([A-Z]{2,6})/);
    if (m) return m[1];
  }
  if (property.type === 'apartment') return 'APT';
  const name = String(property.name || '').trim().toUpperCase();
  if (name.includes('SNELL')) return 'SD';
  if (name.includes('DUNN')) return 'DN';
  const words = name.replace(/[^A-Z0-9\s]/g, '').split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return 'RM';
}

function formatRoomRef(prefix, roomNumber) {
  return `${prefix}${String(roomNumber).padStart(2, '0')}`;
}

app.post('/api/properties', (req, res) => {
  const db = loadSyncedDB();
  const { name, type, address, description, initialRoomCount, defaultRent } = req.body;
  if (!name || !String(name).trim()) {
    return res.status(400).json({ error: 'Property name is required' });
  }

  const propType = type === 'apartment' ? 'apartment' : 'house';
  const property = {
    id: createId('prop'),
    name: String(name).trim(),
    type: propType,
    address: String(address || '').trim(),
    description: String(description || '').trim(),
    createdAt: new Date().toISOString(),
  };
  db.properties.push(property);

  const count = Math.max(0, Math.min(50, Number(initialRoomCount ?? (propType === 'house' ? 7 : 1))));
  const rent = Math.max(0, Number(defaultRent || (propType === 'apartment' ? 6500 : 2500)));
  const prefix = derivePropertyPrefix(property, []);
  const currentMonth = getCurrentMonth();

  for (let i = 1; i <= count; i += 1) {
    const room = {
      id: createId('room'),
      propertyId: property.id,
      name: propType === 'apartment' && count === 1 ? 'Main Apartment' : `Room ${i}`,
      referenceCode: formatRoomRef(prefix, i),
      referenceAliases: [],
      monthlyRent: rent,
      occupied: false,
      tenantName: '',
      tenantPhone: '',
      tenantEmail: '',
      moveInDate: '',
      notes: '',
    };
    db.rooms.push(room);
    db.monthlyRecords.push({
      id: `${room.id}_${currentMonth}`,
      roomId: room.id,
      month: currentMonth,
      occupied: false,
      rentDue: 0,
      note: 'Vacant — not billed',
    });
  }

  writeDB(db);
  res.status(201).json({ property: computePropertySummary(db, property, currentMonth) });
});

app.put('/api/properties/:id', (req, res) => {
  const db = loadSyncedDB();
  const property = db.properties.find((p) => p.id === req.params.id);
  if (!property) return res.status(404).json({ error: 'Property not found' });

  const { name, type, address, description } = req.body;
  if (name !== undefined && String(name).trim()) property.name = String(name).trim();
  if (type === 'house' || type === 'apartment') property.type = type;
  if (address !== undefined) property.address = String(address).trim();
  if (description !== undefined) property.description = String(description).trim();

  writeDB(db);
  res.json({ property: computePropertySummary(db, property, getCurrentMonth()) });
});

app.delete('/api/properties/:id', (req, res) => {
  const db = loadSyncedDB();
  const idx = db.properties.findIndex((p) => p.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Property not found' });

  createBackup('before-delete-property');
  const roomIds = new Set(db.rooms.filter((r) => r.propertyId === req.params.id).map((r) => r.id));
  db.properties.splice(idx, 1);
  db.rooms = db.rooms.filter((r) => !roomIds.has(r.id));
  db.monthlyRecords = db.monthlyRecords.filter((m) => !roomIds.has(m.roomId));
  db.payments = db.payments.filter((p) => !roomIds.has(p.roomId));

  writeDB(db);
  res.json({ ok: true });
});

// ===================== ROOMS & OCCUPANCY =====================

app.get('/api/rooms', (req, res) => {
  const month = req.query.month || getCurrentMonth();
  const db = loadSyncedDB(month);
  const rooms = db.rooms.map((r) => {
    const prop = db.properties.find((p) => p.id === r.propertyId);
    return {
      ...computeRoomSummary(db, r, month),
      propertyName: prop ? prop.name : 'Unknown Property',
      propertyType: prop ? prop.type : 'house',
    };
  });
  res.json({ selectedMonth: month, rooms });
});

app.get('/api/rooms/:id', (req, res) => {
  const month = req.query.month || getCurrentMonth();
  const db = loadSyncedDB(month);
  const room = db.rooms.find((r) => r.id === req.params.id);
  if (!room) return res.status(404).json({ error: 'Room not found' });

  const property = db.properties.find((p) => p.id === room.propertyId);
  const summary = computeRoomSummary(db, room, month);
  const payments = db.payments
    .filter((p) => p.roomId === room.id)
    .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || ''));

  res.json({
    selectedMonth: month,
    property,
    room: summary,
    payments,
    emailAddress: db.settings.email.address,
    ownerName: db.settings.ownerName,
  });
});

app.post('/api/properties/:propertyId/rooms', (req, res) => {
  const db = loadSyncedDB();
  const property = db.properties.find((p) => p.id === req.params.propertyId);
  if (!property) return res.status(404).json({ error: 'Property not found' });

  const {
    name,
    referenceCode,
    referenceAliases,
    monthlyRent,
    occupied,
    tenantName,
    tenantPhone,
    tenantEmail,
    moveInDate,
    notes,
  } = req.body;

  if (!name || !String(name).trim()) {
    return res.status(400).json({ error: 'Room name is required' });
  }

  const existingRooms = db.rooms.filter((r) => r.propertyId === property.id);
  const prefix = derivePropertyPrefix(property, existingRooms);
  const defaultCode = formatRoomRef(prefix, existingRooms.length + 1);
  const cleanCode = String(referenceCode || defaultCode).trim().toUpperCase();

  // Check uniqueness of primary reference code
  const duplicate = db.rooms.find((r) => r.referenceCode.toUpperCase() === cleanCode);
  if (duplicate) {
    return res.status(400).json({ error: `Reference code "${cleanCode}" is already used by another room.` });
  }

  const isOccupied = Boolean(occupied);
  const rentVal = Math.max(0, Number(monthlyRent || 0));
  const currentMonth = getCurrentMonth();

  const room = {
    id: createId('room'),
    propertyId: property.id,
    name: String(name).trim(),
    referenceCode: cleanCode,
    referenceAliases: Array.isArray(referenceAliases)
      ? referenceAliases.map((a) => String(a).trim().toUpperCase()).filter(Boolean)
      : String(referenceAliases || '')
          .split(',')
          .map((a) => a.trim().toUpperCase())
          .filter(Boolean),
    monthlyRent: rentVal,
    occupied: isOccupied,
    tenantName: String(tenantName || '').trim(),
    tenantPhone: String(tenantPhone || '').trim(),
    tenantEmail: String(tenantEmail || '').trim(),
    moveInDate: String(moveInDate || (isOccupied ? `${currentMonth}-01` : '')).trim(),
    notes: String(notes || '').trim(),
  };

  db.rooms.push(room);
  db.monthlyRecords.push({
    id: `${room.id}_${currentMonth}`,
    roomId: room.id,
    month: currentMonth,
    occupied: isOccupied,
    rentDue: isOccupied ? rentVal : 0,
    note: isOccupied ? '' : 'Vacant — not billed',
  });

  writeDB(db);
  res.status(201).json({ room: computeRoomSummary(db, room, currentMonth) });
});

app.put('/api/rooms/:id', (req, res) => {
  const targetMonth = req.body.month || getCurrentMonth();
  const db = loadSyncedDB(targetMonth);
  const room = db.rooms.find((r) => r.id === req.params.id);
  if (!room) return res.status(404).json({ error: 'Room not found' });

  const {
    name,
    referenceCode,
    referenceAliases,
    monthlyRent,
    occupied,
    tenantName,
    tenantPhone,
    tenantEmail,
    moveInDate,
    notes,
  } = req.body;

  if (referenceCode !== undefined) {
    const cleanCode = String(referenceCode).trim().toUpperCase();
    if (!cleanCode) return res.status(400).json({ error: 'Reference code cannot be empty' });
    const duplicate = db.rooms.find((r) => r.id !== room.id && r.referenceCode.toUpperCase() === cleanCode);
    if (duplicate) {
      return res.status(400).json({ error: `Reference code "${cleanCode}" is already used by another room.` });
    }
    room.referenceCode = cleanCode;
  }

  if (name !== undefined && String(name).trim()) room.name = String(name).trim();
  if (referenceAliases !== undefined) {
    room.referenceAliases = Array.isArray(referenceAliases)
      ? referenceAliases.map((a) => String(a).trim().toUpperCase()).filter(Boolean)
      : String(referenceAliases || '')
          .split(',')
          .map((a) => a.trim().toUpperCase())
          .filter(Boolean);
  }
  if (monthlyRent !== undefined) room.monthlyRent = Math.max(0, Number(monthlyRent || 0));
  if (tenantName !== undefined) room.tenantName = String(tenantName).trim();
  if (tenantPhone !== undefined) room.tenantPhone = String(tenantPhone).trim();
  if (tenantEmail !== undefined) room.tenantEmail = String(tenantEmail).trim();
  if (moveInDate !== undefined) room.moveInDate = String(moveInDate).trim();
  if (notes !== undefined) room.notes = String(notes).trim();

  if (occupied !== undefined) {
    room.occupied = Boolean(occupied);
  }

  // Keep targetMonth's billing record synchronized with room occupancy and rent
  let rec = db.monthlyRecords.find((m) => m.roomId === room.id && m.month === targetMonth);
  if (!rec) {
    rec = {
      id: `${room.id}_${targetMonth}`,
      roomId: room.id,
      month: targetMonth,
      occupied: room.occupied,
      rentDue: room.occupied ? room.monthlyRent : 0,
      note: room.occupied ? '' : 'Vacant — not billed',
    };
    db.monthlyRecords.push(rec);
  } else {
    if (occupied !== undefined) {
      rec.occupied = room.occupied;
      rec.rentDue = rec.occupied ? room.monthlyRent : 0;
      rec.note = rec.occupied ? '' : 'Vacant — not billed';
    } else if (monthlyRent !== undefined && rec.occupied) {
      rec.rentDue = room.monthlyRent;
    }
  }

  writeDB(db);
  res.json({ room: computeRoomSummary(db, room, targetMonth) });
});

/**
 * Dedicated endpoint to toggle Occupied / Vacant for a specific room and month.
 * When marked Vacant, rentDue for that month is immediately set to 0 so outstanding
 * balance does NOT increase for vacant months.
 */
app.patch('/api/rooms/:id/occupancy', (req, res) => {
  const month = req.body.month || getCurrentMonth();
  const db = loadSyncedDB(month);
  const room = db.rooms.find((r) => r.id === req.params.id);
  if (!room) return res.status(404).json({ error: 'Room not found' });

  const occupied = Boolean(req.body.occupied);
  const customRent = req.body.rentDue !== undefined ? Math.max(0, Number(req.body.rentDue)) : room.monthlyRent;

  // Update the room's default occupied flag if editing current or latest month
  const currentMonth = getCurrentMonth();
  if (month >= currentMonth) {
    room.occupied = occupied;
  }

  let rec = db.monthlyRecords.find((m) => m.roomId === room.id && m.month === month);
  if (!rec) {
    rec = {
      id: `${room.id}_${month}`,
      roomId: room.id,
      month,
      occupied,
      rentDue: occupied ? customRent : 0,
      note: occupied ? '' : 'Vacant — not billed',
    };
    db.monthlyRecords.push(rec);
  } else {
    rec.occupied = occupied;
    rec.rentDue = occupied ? customRent : 0;
    rec.note = occupied ? (req.body.note || '') : 'Vacant — not billed';
  }

  writeDB(db);
  res.json({
    room: computeRoomSummary(db, room, month),
    message: occupied
      ? `${room.name} marked Occupied for ${month} (Rent billed: R ${rec.rentDue.toLocaleString('en-ZA')})`
      : `${room.name} marked Vacant for ${month} (R 0.00 billed — outstanding balance unchanged)`,
  });
});

app.delete('/api/rooms/:id', (req, res) => {
  const db = loadSyncedDB();
  const idx = db.rooms.findIndex((r) => r.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Room not found' });

  createBackup('before-delete-room');
  db.rooms.splice(idx, 1);
  db.monthlyRecords = db.monthlyRecords.filter((m) => m.roomId !== req.params.id);
  db.payments = db.payments.filter((p) => p.roomId !== req.params.id);

  writeDB(db);
  res.json({ ok: true });
});

// ===================== MONTHLY BILLING SHEET =====================

app.get('/api/monthly', (req, res) => {
  const month = req.query.month || getCurrentMonth();
  const db = loadSyncedDB(month);
  const summary = computeDashboardSummary(db, month);
  res.json({
    selectedMonth: month,
    availableMonths: summary.availableMonths,
    totals: summary.totals,
    properties: summary.properties,
  });
});

// Add/open a new month (e.g. next month preview or past month backfill)
app.post('/api/monthly/open', (req, res) => {
  const { month } = req.body;
  if (!month || !/^\d{4}-\d{2}$/.test(month)) {
    return res.status(400).json({ error: 'Valid month (YYYY-MM) is required' });
  }
  const db = loadSyncedDB(month);
  res.json({
    ok: true,
    selectedMonth: month,
    availableMonths: getAvailableMonths(db),
  });
});

// ===================== PAYMENTS =====================

app.get('/api/payments', (req, res) => {
  const db = loadSyncedDB();
  const { propertyId, roomId, month, source, search } = req.query;

  let items = db.payments.map((p) => {
    const room = db.rooms.find((r) => r.id === p.roomId);
    const prop = room ? db.properties.find((pr) => pr.id === room.propertyId) : null;
    return {
      ...p,
      roomName: room ? room.name : 'Unknown Room',
      referenceCode: room ? room.referenceCode : p.reference,
      tenantName: room ? room.tenantName : '',
      propertyId: prop ? prop.id : null,
      propertyName: prop ? prop.name : 'Unknown Property',
    };
  });

  if (propertyId) items = items.filter((p) => p.propertyId === propertyId);
  if (roomId) items = items.filter((p) => p.roomId === roomId);
  if (month) items = items.filter((p) => p.billingMonth === month);
  if (source) items = items.filter((p) => p.source === source);
  if (search) {
    const q = String(search).toLowerCase();
    items = items.filter((p) =>
      `${p.roomName} ${p.propertyName} ${p.tenantName} ${p.reference} ${p.notes} ${p.sender} ${p.emailSubject}`
        .toLowerCase()
        .includes(q)
    );
  }

  items.sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || ''));

  const totalAmount = Number(items.reduce((s, p) => s + Number(p.amount || 0), 0).toFixed(2));
  const emailCount = items.filter((p) => p.source === 'email').length;
  const manualCount = items.filter((p) => p.source !== 'email').length;

  res.json({
    payments: items,
    stats: {
      count: items.length,
      totalAmount,
      emailCount,
      manualCount,
    },
    availableMonths: getAvailableMonths(db),
  });
});

app.post('/api/payments', (req, res) => {
  const { roomId, amount, date, billingMonth, reference, source, paymentMethod, notes } = req.body;
  const numericAmount = Number(amount);
  if (!roomId) return res.status(400).json({ error: 'Please select a room/unit' });
  if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    return res.status(400).json({ error: 'Please enter a valid positive payment amount' });
  }

  const payDate = date || new Date().toISOString().slice(0, 10);
  const payMonth = billingMonth || payDate.slice(0, 7);
  const db = loadSyncedDB(payMonth);

  const room = db.rooms.find((r) => r.id === roomId);
  if (!room) return res.status(404).json({ error: 'Selected room not found' });

  const allowedMethods = new Set(['cash', 'eft', 'deposit', 'other']);
  const method = allowedMethods.has(paymentMethod) ? paymentMethod : 'cash';

  const payment = {
    id: createId('pay'),
    roomId: room.id,
    amount: Number(numericAmount.toFixed(2)),
    date: payDate,
    billingMonth: payMonth,
    reference: String(reference || room.referenceCode).trim().toUpperCase(),
    source: source === 'email' ? 'email' : 'manual',
    paymentMethod: source === 'email' ? 'eft' : method,
    sender: '',
    emailSubject: '',
    notes: String(notes || '').trim(),
    createdAt: new Date().toISOString(),
  };

  db.payments.push(payment);
  writeDB(db);

  res.status(201).json({
    payment,
    room: computeRoomSummary(db, room, payMonth),
  });
});

app.delete('/api/payments/:id', (req, res) => {
  const db = loadSyncedDB();
  const idx = db.payments.findIndex((p) => p.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Payment not found' });

  const removed = db.payments.splice(idx, 1)[0];
  // If an email log was linked to this payment, mark it unmatched again so it's transparent
  const linkedLog = db.emailLogs.find((e) => e.paymentId === removed.id);
  if (linkedLog) {
    linkedLog.paymentId = null;
    linkedLog.matchedRoomId = null;
    linkedLog.status = 'unmatched';
  }

  writeDB(db);
  res.json({ ok: true });
});

// ===================== EMAIL SYNC & PARSING =====================

app.get('/api/email/logs', (req, res) => {
  const db = loadSyncedDB();
  const logs = db.emailLogs.map((log) => {
    const room = log.matchedRoomId ? db.rooms.find((r) => r.id === log.matchedRoomId) : null;
    const prop = room ? db.properties.find((p) => p.id === room.propertyId) : null;
    return {
      ...log,
      roomName: room ? room.name : null,
      roomReferenceCode: room ? room.referenceCode : null,
      propertyName: prop ? prop.name : null,
    };
  });

  res.json({
    emailConfig: {
      address: db.settings.email.address,
      imapHost: db.settings.email.imapHost,
      imapPort: db.settings.email.imapPort,
      folder: db.settings.email.folder,
      lookbackDays: db.settings.email.lookbackDays,
      hasAppPassword: Boolean(db.settings.email.appPassword),
      autoSyncEnabled: Boolean(db.settings.email.autoSyncEnabled),
      autoSyncIntervalMinutes: db.settings.email.autoSyncIntervalMinutes || 15,
      lastSyncAt: db.settings.email.lastSyncAt,
      lastSyncStatus: db.settings.email.lastSyncStatus,
    },
    counts: {
      total: logs.length,
      matched: logs.filter((l) => l.status === 'matched').length,
      unmatched: logs.filter((l) => l.status === 'unmatched').length,
      ignored: logs.filter((l) => l.status === 'ignored').length,
    },
    logs,
  });
});

// Trigger real Gmail IMAP sync
app.post('/api/email/sync', async (req, res) => {
  const db = loadSyncedDB();
  try {
    const result = await syncGmailInbox(db);
    writeDB(db);
    res.json({
      ok: true,
      result,
      lastSyncAt: db.settings.email.lastSyncAt,
      lastSyncStatus: db.settings.email.lastSyncStatus,
    });
  } catch (err) {
    writeDB(db);
    res.status(400).json({ error: err.message });
  }
});

// Test Gmail IMAP connection
app.post('/api/email/test', async (req, res) => {
  const db = loadSyncedDB();
  const testConfig = {
    ...db.settings.email,
    address: req.body.address || db.settings.email.address,
    imapHost: req.body.imapHost || db.settings.email.imapHost || 'imap.gmail.com',
    imapPort: Number(req.body.imapPort || db.settings.email.imapPort || 993),
    folder: req.body.folder || db.settings.email.folder || 'INBOX',
    appPassword:
      req.body.appPassword && !req.body.appPassword.includes('••')
        ? req.body.appPassword.replace(/\s+/g, '')
        : db.settings.email.appPassword,
  };

  try {
    const info = await testImapConnection(testConfig);
    res.json(info);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Parse & ingest a pasted / simulated payment email into zvarivadzat@gmail.com
app.post('/api/email/ingest', (req, res) => {
  const db = loadSyncedDB();
  const { from, to, subject, body, date, previewOnly } = req.body;

  if (!subject && !body) {
    return res.status(400).json({ error: 'Please provide an email subject or body text.' });
  }

  const emailObj = {
    messageId: `manual_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    from: from || 'FNB Payment Notification <inContact@fnb.co.za>',
    to: to || db.settings.email.address,
    subject: subject || '',
    body: body || '',
    date: date || new Date().toISOString(),
  };

  if (previewOnly) {
    const parsed = parsePaymentEmail(emailObj, db.rooms);
    const prop = parsed.matchedRoom
      ? db.properties.find((p) => p.id === parsed.matchedRoom.propertyId)
      : null;
    return res.json({
      preview: {
        ...parsed,
        matchedPropertyName: prop ? prop.name : null,
      },
    });
  }

  const result = ingestEmailsIntoDB(db, [emailObj], {
    forceIncludeAll: true,
    createId,
  });
  writeDB(db);

  res.status(201).json({
    ok: true,
    result,
  });
});

// Manually assign an unmatched email to a room (and optionally save its reference as an alias)
app.post('/api/email/logs/:id/assign', (req, res) => {
  const db = loadSyncedDB();
  const log = db.emailLogs.find((e) => e.id === req.params.id);
  if (!log) return res.status(404).json({ error: 'Email log not found' });

  const { roomId, amount, billingMonth, saveAsAlias } = req.body;
  const room = db.rooms.find((r) => r.id === roomId);
  if (!room) return res.status(404).json({ error: 'Selected room not found' });

  const numericAmount = Number(amount || log.detectedAmount);
  if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    return res.status(400).json({ error: 'Please enter a valid payment amount' });
  }

  const isoDate = (log.date || new Date().toISOString()).slice(0, 10);
  const payMonth = billingMonth || isoDate.slice(0, 7);

  // If previously linked to another payment, remove old one
  if (log.paymentId) {
    db.payments = db.payments.filter((p) => p.id !== log.paymentId);
  }

  const payment = {
    id: createId('pay'),
    roomId: room.id,
    amount: Number(numericAmount.toFixed(2)),
    date: isoDate,
    billingMonth: payMonth,
    reference: log.detectedReference || room.referenceCode,
    source: 'email',
    sender: log.from,
    emailSubject: log.subject,
    notes: `Assigned from email (${log.subject})`,
    createdAt: new Date().toISOString(),
  };

  db.payments.push(payment);
  log.status = 'matched';
  log.matchedRoomId = room.id;
  log.paymentId = payment.id;
  log.detectedAmount = payment.amount;

  if (saveAsAlias && log.detectedReference) {
    const alias = log.detectedReference.trim().toUpperCase();
    if (alias && alias !== room.referenceCode && !(room.referenceAliases || []).includes(alias)) {
      room.referenceAliases = [...(room.referenceAliases || []), alias];
    }
  }

  writeDB(db);
  res.json({
    ok: true,
    payment,
    log,
    room: computeRoomSummary(db, room, payMonth),
  });
});

// Dismiss / ignore an unmatched email
app.patch('/api/email/logs/:id/ignore', (req, res) => {
  const db = loadSyncedDB();
  const log = db.emailLogs.find((e) => e.id === req.params.id);
  if (!log) return res.status(404).json({ error: 'Email log not found' });
  log.status = 'ignored';
  writeDB(db);
  res.json({ ok: true, log });
});

// ===================== SETTINGS & BACKUP =====================

app.get('/api/settings', (req, res) => {
  const db = loadSyncedDB();
  res.json({ settings: publicSettings(db.settings) });
});

app.put('/api/settings', (req, res) => {
  const db = loadSyncedDB();
  const { ownerName, dueDayOfMonth, email } = req.body;

  if (ownerName !== undefined && String(ownerName).trim()) {
    db.settings.ownerName = String(ownerName).trim();
  }
  if (dueDayOfMonth !== undefined) {
    db.settings.dueDayOfMonth = Math.max(1, Math.min(28, Number(dueDayOfMonth || 5)));
  }

  if (email && typeof email === 'object') {
    if (email.address !== undefined && String(email.address).trim()) {
      db.settings.email.address = String(email.address).trim();
    }
    if (email.imapHost !== undefined && String(email.imapHost).trim()) {
      db.settings.email.imapHost = String(email.imapHost).trim();
    }
    if (email.imapPort !== undefined) {
      db.settings.email.imapPort = Number(email.imapPort || 993);
    }
    if (email.folder !== undefined && String(email.folder).trim()) {
      db.settings.email.folder = String(email.folder).trim();
    }
    if (email.lookbackDays !== undefined) {
      db.settings.email.lookbackDays = Math.max(1, Math.min(365, Number(email.lookbackDays || 45)));
    }
    if (email.autoSyncEnabled !== undefined) {
      db.settings.email.autoSyncEnabled = Boolean(email.autoSyncEnabled);
    }
    if (email.autoSyncIntervalMinutes !== undefined) {
      db.settings.email.autoSyncIntervalMinutes = Math.max(5, Math.min(1440, Number(email.autoSyncIntervalMinutes || 15)));
    }
    // Only update appPassword if user actually provided a new value (not masked dots)
    if (email.appPassword !== undefined && !String(email.appPassword).includes('••')) {
      const cleaned = String(email.appPassword).replace(/\s+/g, '');
      if (cleaned || email.clearAppPassword) {
        db.settings.email.appPassword = cleaned;
      }
    }
    if (email.clearAppPassword) {
      db.settings.email.appPassword = '';
    }
  }

  writeDB(db);
  configureAutoSync();
  res.json({ settings: publicSettings(db.settings) });
});

app.get('/api/backup/export', (req, res) => {
  const db = loadSyncedDB();
  const safeClone = JSON.parse(JSON.stringify(db));
  // Never export Gmail App Password in plain backup files
  if (safeClone.settings && safeClone.settings.email) {
    safeClone.settings.email.appPassword = '';
  }
  const stamp = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Disposition', `attachment; filename="rental-manager-backup-${stamp}.json"`);
  res.setHeader('Content-Type', 'application/json');
  res.send(JSON.stringify(safeClone, null, 2));
});

app.post('/api/backup/import', (req, res) => {
  const payload = req.body;
  if (!payload || !Array.isArray(payload.properties) || !Array.isArray(payload.rooms)) {
    return res.status(400).json({ error: 'Invalid backup file format.' });
  }
  createBackup('before-import');
  const current = readDB();
  // Preserve existing Gmail App Password if imported backup has it blank
  if (payload.settings && payload.settings.email && !payload.settings.email.appPassword) {
    payload.settings.email.appPassword = current.settings.email.appPassword || '';
  }
  writeDB(payload);
  res.json({ ok: true, message: 'Backup restored successfully.' });
});

app.post('/api/backup/reset-sample', (req, res) => {
  const existing = readDB();
  const savedPass = existing.settings?.email?.appPassword || '';
  const seed = resetToSeedData();
  if (savedPass) {
    seed.settings.email.appPassword = savedPass;
    writeDB(seed);
  }
  res.json({ ok: true, message: 'Sample data restored.' });
});

// ===================== AUTO-SYNC SCHEDULER =====================

let autoSyncTimer = null;

function configureAutoSync() {
  if (autoSyncTimer) {
    clearInterval(autoSyncTimer);
    autoSyncTimer = null;
  }
  const db = readDB();
  const emailCfg = db.settings.email;
  if (emailCfg.autoSyncEnabled && emailCfg.appPassword) {
    const ms = Math.max(5, Number(emailCfg.autoSyncIntervalMinutes || 15)) * 60 * 1000;
    autoSyncTimer = setInterval(async () => {
      try {
        const freshDb = loadSyncedDB();
        await syncGmailInbox(freshDb);
        writeDB(freshDb);
      } catch (err) {
        console.error('[AutoSync] Failed:', err.message);
      }
    }, ms);
  }
}

// Start server
app.listen(PORT, () => {
  loadSyncedDB();
  configureAutoSync();
  console.log(`\n  Rental Management System running at: http://localhost:${PORT}`);
  console.log(`  Email tracking configured for: ${readDB().settings.email.address}\n`);
});
