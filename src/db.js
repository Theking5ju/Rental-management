const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = path.join(__dirname, '..', 'data');
const DB_PATH = path.join(DATA_DIR, 'rental-db.json');
const BACKUP_DIR = path.join(DATA_DIR, 'backups');

function ensureDirs() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(BACKUP_DIR)) fs.mkdirSync(BACKUP_DIR, { recursive: true });
}

function getCurrentMonth(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function getPreviousMonths(count, fromDate = new Date()) {
  const months = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(fromDate.getFullYear(), fromDate.getMonth() - i, 1);
    months.push(getCurrentMonth(d));
  }
  return months;
}

function createId(prefix) {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function buildSeedData() {
  const now = new Date();
  const recentMonths = getPreviousMonths(3, now); // e.g. 2 months ago, last month, current month
  const [m0, m1, m2] = recentMonths;

  const properties = [
    {
      id: 'prop_house_1',
      name: 'Snell Drive',
      type: 'house',
      address: 'Snell Drive',
      description: '7-room rental house',
      createdAt: now.toISOString(),
    },
    {
      id: 'prop_house_2',
      name: 'Dunn Street',
      type: 'house',
      address: 'Dunn Street',
      description: '7-room rental house',
      createdAt: now.toISOString(),
    },
    {
      id: 'prop_apt_1',
      name: 'Braamfontein',
      type: 'apartment',
      address: 'Braamfontein',
      description: 'Single whole-unit rental apartment',
      createdAt: now.toISOString(),
    },
  ];

  const rooms = [
    // Snell Drive (7 rooms: SD01 - SD07)
    { id: 'room_h1_1', propertyId: 'prop_house_1', name: 'Room 1', referenceCode: 'SD01', referenceAliases: ['SD-01', 'SNELL 1'], monthlyRent: 2500, occupied: true, tenantName: 'Thabo Mokoena', tenantPhone: '082 411 2201', tenantEmail: '', moveInDate: `${m0}-01`, notes: 'Main front room' },
    { id: 'room_h1_2', propertyId: 'prop_house_1', name: 'Room 2', referenceCode: 'SD02', referenceAliases: ['SD-02', 'SNELL 2'], monthlyRent: 2500, occupied: true, tenantName: 'Lerato Ndlovu', tenantPhone: '083 512 3302', tenantEmail: '', moveInDate: `${m0}-01`, notes: '' },
    { id: 'room_h1_3', propertyId: 'prop_house_1', name: 'Room 3', referenceCode: 'SD03', referenceAliases: ['SD-03', 'SNELL 3'], monthlyRent: 2300, occupied: true, tenantName: 'Sipho Dlamini', tenantPhone: '071 613 4403', tenantEmail: '', moveInDate: `${m0}-01`, notes: '' },
    { id: 'room_h1_4', propertyId: 'prop_house_1', name: 'Room 4', referenceCode: 'SD04', referenceAliases: ['SD-04', 'SNELL 4'], monthlyRent: 2300, occupied: false, tenantName: '', tenantPhone: '', tenantEmail: '', moveInDate: '', notes: 'Vacant this month — no rent charged' },
    { id: 'room_h1_5', propertyId: 'prop_house_1', name: 'Room 5', referenceCode: 'SD05', referenceAliases: ['SD-05', 'SNELL 5'], monthlyRent: 2400, occupied: true, tenantName: 'Nomsa Khumalo', tenantPhone: '079 714 5505', tenantEmail: '', moveInDate: `${m0}-01`, notes: '' },
    { id: 'room_h1_6', propertyId: 'prop_house_1', name: 'Room 6', referenceCode: 'SD06', referenceAliases: ['SD-06', 'SNELL 6'], monthlyRent: 2400, occupied: true, tenantName: 'Kabelo Sithole', tenantPhone: '061 815 6606', tenantEmail: '', moveInDate: `${m1}-01`, notes: '' },
    { id: 'room_h1_7', propertyId: 'prop_house_1', name: 'Room 7', referenceCode: 'SD07', referenceAliases: ['SD-07', 'SNELL 7'], monthlyRent: 2200, occupied: true, tenantName: 'Zanele Maseko', tenantPhone: '072 916 7707', tenantEmail: '', moveInDate: `${m0}-01`, notes: 'Back courtyard room' },

    // Dunn Street (7 rooms: DN01 - DN07)
    { id: 'room_h2_1', propertyId: 'prop_house_2', name: 'Room 1', referenceCode: 'DN01', referenceAliases: ['DN-01', 'DUNN 1'], monthlyRent: 2600, occupied: true, tenantName: 'Bongani Zulu', tenantPhone: '082 301 1101', tenantEmail: '', moveInDate: `${m0}-01`, notes: '' },
    { id: 'room_h2_2', propertyId: 'prop_house_2', name: 'Room 2', referenceCode: 'DN02', referenceAliases: ['DN-02', 'DUNN 2'], monthlyRent: 2600, occupied: true, tenantName: 'Precious Mahlangu', tenantPhone: '084 302 2202', tenantEmail: '', moveInDate: `${m0}-01`, notes: '' },
    { id: 'room_h2_3', propertyId: 'prop_house_2', name: 'Room 3', referenceCode: 'DN03', referenceAliases: ['DN-03', 'DUNN 3'], monthlyRent: 2400, occupied: true, tenantName: 'Tshepo Molefe', tenantPhone: '073 303 3303', tenantEmail: '', moveInDate: `${m0}-01`, notes: '' },
    { id: 'room_h2_4', propertyId: 'prop_house_2', name: 'Room 4', referenceCode: 'DN04', referenceAliases: ['DN-04', 'DUNN 4'], monthlyRent: 2400, occupied: true, tenantName: 'Ayanda Nkosi', tenantPhone: '078 304 4404', tenantEmail: '', moveInDate: `${m0}-01`, notes: '' },
    { id: 'room_h2_5', propertyId: 'prop_house_2', name: 'Room 5', referenceCode: 'DN05', referenceAliases: ['DN-05', 'DUNN 5'], monthlyRent: 2300, occupied: false, tenantName: '', tenantPhone: '', tenantEmail: '', moveInDate: '', notes: 'Vacant — ready for new tenant' },
    { id: 'room_h2_6', propertyId: 'prop_house_2', name: 'Room 6', referenceCode: 'DN06', referenceAliases: ['DN-06', 'DUNN 6'], monthlyRent: 2300, occupied: true, tenantName: 'Mandla Gumede', tenantPhone: '065 306 6606', tenantEmail: '', moveInDate: `${m0}-01`, notes: '' },
    { id: 'room_h2_7', propertyId: 'prop_house_2', name: 'Room 7', referenceCode: 'DN07', referenceAliases: ['DN-07', 'DUNN 7'], monthlyRent: 2500, occupied: true, tenantName: 'Palesa Radebe', tenantPhone: '076 307 7707', tenantEmail: '', moveInDate: `${m0}-01`, notes: '' },

    // Braamfontein Apartment (1 whole unit: APT01)
    { id: 'room_apt_1', propertyId: 'prop_apt_1', name: 'Main Apartment', referenceCode: 'APT01', referenceAliases: ['APT-01', 'APARTMENT', 'BRAAMFONTEIN'], monthlyRent: 6500, occupied: true, tenantName: 'David & Grace Banda', tenantPhone: '082 777 8899', tenantEmail: '', moveInDate: `${m0}-01`, notes: 'Whole apartment unit (2 bed, 1 bath)' },
  ];

  // Build realistic monthly records across the 3 recent months
  const monthlyRecords = [];
  for (const room of rooms) {
    for (const month of recentMonths) {
      let isOccupied = room.occupied;
      // Show realistic occupancy changes across months:
      // House 1 Room 4 was occupied in m0, vacant in m1 & m2
      if (room.id === 'room_h1_4') isOccupied = month === m0;
      // House 1 Room 6 moved in at m1 (vacant in m0)
      if (room.id === 'room_h1_6') isOccupied = month !== m0;
      // House 2 Room 5 was vacant all 3 months
      if (room.id === 'room_h2_5') isOccupied = false;

      monthlyRecords.push({
        id: `${room.id}_${month}`,
        roomId: room.id,
        month,
        occupied: isOccupied,
        rentDue: isOccupied ? room.monthlyRent : 0,
        note: isOccupied ? '' : 'Vacant — not billed',
      });
    }
  }

  // Build sample payments so Dashboard & Ledgers immediately show paid, partial, overdue, and email-matched examples
  const payments = [
    // m0 (2 months ago) - all occupied paid in full
    { id: 'pay_seed_01', roomId: 'room_h1_1', amount: 2500, date: `${m0}-02`, billingMonth: m0, reference: 'SD01', source: 'email', sender: 'FNB Payment Notification <inContact@fnb.co.za>', emailSubject: 'FNB :-) R2,500.00 paid to cheque a/c Ref: SD01', notes: 'Auto-matched via email reference SD01', createdAt: `${m0}-02T09:15:00.000Z` },
    { id: 'pay_seed_02', roomId: 'room_h1_2', amount: 2500, date: `${m0}-03`, billingMonth: m0, reference: 'SD02', source: 'email', sender: 'Capitec Bank <notifications@capitecbank.co.za>', emailSubject: 'Capitec: Payment Received R2500.00 Ref SD02', notes: 'Auto-matched via email reference SD02', createdAt: `${m0}-03T11:20:00.000Z` },
    { id: 'pay_seed_03', roomId: 'room_h1_3', amount: 2300, date: `${m0}-04`, billingMonth: m0, reference: 'SD03', source: 'manual', paymentMethod: 'cash', sender: '', emailSubject: '', notes: 'Cash payment', createdAt: `${m0}-04T14:00:00.000Z` },
    { id: 'pay_seed_04', roomId: 'room_h1_4', amount: 2300, date: `${m0}-02`, billingMonth: m0, reference: 'SD04', source: 'email', sender: 'Standard Bank <alerts@standardbank.co.za>', emailSubject: 'Payment Received: R 2,300.00 (Ref: SD04)', notes: 'Final month before room became vacant', createdAt: `${m0}-02T10:00:00.000Z` },
    { id: 'pay_seed_05', roomId: 'room_h1_5', amount: 2400, date: `${m0}-01`, billingMonth: m0, reference: 'SD05', source: 'email', sender: 'FNB Payment Notification <inContact@fnb.co.za>', emailSubject: 'FNB :-) R2,400.00 paid Ref: SD05', notes: 'Auto-matched via email', createdAt: `${m0}-01T08:40:00.000Z` },
    { id: 'pay_seed_06', roomId: 'room_h1_7', amount: 2200, date: `${m0}-05`, billingMonth: m0, reference: 'SD07', source: 'manual', paymentMethod: 'eft', sender: '', emailSubject: '', notes: 'EFT verified', createdAt: `${m0}-05T16:10:00.000Z` },
    { id: 'pay_seed_07', roomId: 'room_h2_1', amount: 2600, date: `${m0}-02`, billingMonth: m0, reference: 'DN01', source: 'email', sender: 'Absa NotifyMe <notifyme@absa.co.za>', emailSubject: 'Absa: Credit R2,600.00 Ref DN01', notes: 'Auto-matched via email', createdAt: `${m0}-02T12:00:00.000Z` },
    { id: 'pay_seed_08', roomId: 'room_h2_2', amount: 2600, date: `${m0}-03`, billingMonth: m0, reference: 'DN02', source: 'email', sender: 'Nedbank <alerts@nedbank.co.za>', emailSubject: 'Nedbank Payment R2,600.00 Ref: DN02', notes: 'Auto-matched via email', createdAt: `${m0}-03T09:30:00.000Z` },
    { id: 'pay_seed_09', roomId: 'room_h2_3', amount: 2400, date: `${m0}-04`, billingMonth: m0, reference: 'DN03', source: 'email', sender: 'Capitec Bank <notifications@capitecbank.co.za>', emailSubject: 'Capitec: R2,400.00 paid Ref DN03', notes: 'Auto-matched via email', createdAt: `${m0}-04T10:15:00.000Z` },
    { id: 'pay_seed_10', roomId: 'room_h2_4', amount: 2400, date: `${m0}-02`, billingMonth: m0, reference: 'DN04', source: 'manual', paymentMethod: 'cash', sender: '', emailSubject: '', notes: 'Paid cash', createdAt: `${m0}-02T15:00:00.000Z` },
    { id: 'pay_seed_11', roomId: 'room_h2_6', amount: 2300, date: `${m0}-05`, billingMonth: m0, reference: 'DN06', source: 'email', sender: 'FNB Payment Notification <inContact@fnb.co.za>', emailSubject: 'FNB :-) R2,300.00 paid Ref: DN06', notes: 'Auto-matched via email', createdAt: `${m0}-05T11:00:00.000Z` },
    { id: 'pay_seed_12', roomId: 'room_h2_7', amount: 2500, date: `${m0}-01`, billingMonth: m0, reference: 'DN07', source: 'email', sender: 'FNB Payment Notification <inContact@fnb.co.za>', emailSubject: 'FNB :-) R2,500.00 paid Ref: DN07', notes: 'Auto-matched via email', createdAt: `${m0}-01T09:05:00.000Z` },
    { id: 'pay_seed_13', roomId: 'room_apt_1', amount: 6500, date: `${m0}-01`, billingMonth: m0, reference: 'APT01', source: 'email', sender: 'FNB Payment Notification <inContact@fnb.co.za>', emailSubject: 'FNB :-) R6,500.00 paid Ref: APT01', notes: 'Auto-matched via email', createdAt: `${m0}-01T07:55:00.000Z` },

    // m1 (last month) - mostly paid, one partial (SD03 short R500), one unpaid (DN06)
    { id: 'pay_seed_14', roomId: 'room_h1_1', amount: 2500, date: `${m1}-02`, billingMonth: m1, reference: 'SD01', source: 'email', sender: 'FNB Payment Notification <inContact@fnb.co.za>', emailSubject: 'FNB :-) R2,500.00 paid Ref: SD01', notes: 'Auto-matched via email', createdAt: `${m1}-02T08:12:00.000Z` },
    { id: 'pay_seed_15', roomId: 'room_h1_2', amount: 2500, date: `${m1}-03`, billingMonth: m1, reference: 'SD02', source: 'email', sender: 'Capitec Bank <notifications@capitecbank.co.za>', emailSubject: 'Capitec: Payment Received R2,500.00 Ref SD02', notes: 'Auto-matched via email', createdAt: `${m1}-03T10:45:00.000Z` },
    { id: 'pay_seed_16', roomId: 'room_h1_3', amount: 1800, date: `${m1}-06`, billingMonth: m1, reference: 'SD03', source: 'email', sender: 'Standard Bank <alerts@standardbank.co.za>', emailSubject: 'Payment Received R1,800.00 Ref: SD03', notes: 'Partial payment (R500 remaining)', createdAt: `${m1}-06T13:20:00.000Z` },
    { id: 'pay_seed_17', roomId: 'room_h1_5', amount: 2400, date: `${m1}-02`, billingMonth: m1, reference: 'SD05', source: 'email', sender: 'FNB Payment Notification <inContact@fnb.co.za>', emailSubject: 'FNB :-) R2,400.00 paid Ref: SD05', notes: 'Auto-matched via email', createdAt: `${m1}-02T09:00:00.000Z` },
    { id: 'pay_seed_18', roomId: 'room_h1_6', amount: 2400, date: `${m1}-01`, billingMonth: m1, reference: 'SD06', source: 'manual', paymentMethod: 'cash', sender: '', emailSubject: '', notes: 'First month rent on move-in', createdAt: `${m1}-01T12:00:00.000Z` },
    { id: 'pay_seed_19', roomId: 'room_h1_7', amount: 2200, date: `${m1}-04`, billingMonth: m1, reference: 'SD07', source: 'email', sender: 'Capitec Bank <notifications@capitecbank.co.za>', emailSubject: 'Capitec: R2,200.00 Ref SD07', notes: 'Auto-matched via email', createdAt: `${m1}-04T11:30:00.000Z` },
    { id: 'pay_seed_20', roomId: 'room_h2_1', amount: 2600, date: `${m1}-02`, billingMonth: m1, reference: 'DN01', source: 'email', sender: 'Absa NotifyMe <notifyme@absa.co.za>', emailSubject: 'Absa: Credit R2,600.00 Ref DN01', notes: 'Auto-matched via email', createdAt: `${m1}-02T10:15:00.000Z` },
    { id: 'pay_seed_21', roomId: 'room_h2_2', amount: 2600, date: `${m1}-02`, billingMonth: m1, reference: 'DN02', source: 'email', sender: 'Nedbank <alerts@nedbank.co.za>', emailSubject: 'Nedbank Payment R2,600.00 Ref: DN02', notes: 'Auto-matched via email', createdAt: `${m1}-02T11:50:00.000Z` },
    { id: 'pay_seed_22', roomId: 'room_h2_3', amount: 2400, date: `${m1}-03`, billingMonth: m1, reference: 'DN03', source: 'email', sender: 'Capitec Bank <notifications@capitecbank.co.za>', emailSubject: 'Capitec: R2,400.00 Ref DN03', notes: 'Auto-matched via email', createdAt: `${m1}-03T15:10:00.000Z` },
    { id: 'pay_seed_23', roomId: 'room_h2_4', amount: 2400, date: `${m1}-04`, billingMonth: m1, reference: 'DN04', source: 'manual', paymentMethod: 'cash', sender: '', emailSubject: '', notes: 'Cash', createdAt: `${m1}-04T17:00:00.000Z` },
    { id: 'pay_seed_24', roomId: 'room_h2_7', amount: 2500, date: `${m1}-01`, billingMonth: m1, reference: 'DN07', source: 'email', sender: 'FNB Payment Notification <inContact@fnb.co.za>', emailSubject: 'FNB :-) R2,500.00 paid Ref: DN07', notes: 'Auto-matched via email', createdAt: `${m1}-01T08:40:00.000Z` },
    { id: 'pay_seed_25', roomId: 'room_apt_1', amount: 6500, date: `${m1}-01`, billingMonth: m1, reference: 'APT01', source: 'email', sender: 'FNB Payment Notification <inContact@fnb.co.za>', emailSubject: 'FNB :-) R6,500.00 paid Ref: APT01', notes: 'Auto-matched via email', createdAt: `${m1}-01T07:50:00.000Z` },

    // m2 (current month) - several paid, some still outstanding so user can test Email Sync & Simulator!
    { id: 'pay_seed_26', roomId: 'room_h1_1', amount: 2500, date: `${m2}-02`, billingMonth: m2, reference: 'SD01', source: 'email', sender: 'FNB Payment Notification <inContact@fnb.co.za>', emailSubject: 'FNB :-) R2,500.00 paid Ref: SD01', notes: 'Auto-matched via email', createdAt: `${m2}-02T08:30:00.000Z` },
    { id: 'pay_seed_27', roomId: 'room_h1_2', amount: 2500, date: `${m2}-03`, billingMonth: m2, reference: 'SD02', source: 'email', sender: 'Capitec Bank <notifications@capitecbank.co.za>', emailSubject: 'Capitec: R2,500.00 paid Ref SD02', notes: 'Auto-matched via email', createdAt: `${m2}-03T09:45:00.000Z` },
    { id: 'pay_seed_28', roomId: 'room_h2_1', amount: 2600, date: `${m2}-02`, billingMonth: m2, reference: 'DN01', source: 'email', sender: 'Absa NotifyMe <notifyme@absa.co.za>', emailSubject: 'Absa: Credit R2,600.00 Ref DN01', notes: 'Auto-matched via email', createdAt: `${m2}-02T10:15:00.000Z` },
    { id: 'pay_seed_29', roomId: 'room_h2_2', amount: 1500, date: `${m2}-04`, billingMonth: m2, reference: 'DN02', source: 'email', sender: 'Nedbank <alerts@nedbank.co.za>', emailSubject: 'Nedbank Payment R1,500.00 Ref: DN02', notes: 'Part payment for current month', createdAt: `${m2}-04T11:00:00.000Z` },
    { id: 'pay_seed_30', roomId: 'room_apt_1', amount: 6500, date: `${m2}-01`, billingMonth: m2, reference: 'APT01', source: 'email', sender: 'FNB Payment Notification <inContact@fnb.co.za>', emailSubject: 'FNB :-) R6,500.00 paid Ref: APT01', notes: 'Auto-matched via email', createdAt: `${m2}-01T08:05:00.000Z` },
  ];

  // Sample email sync log (including one unmatched email so Dad can see how "Assign to Room" works)
  const emailLogs = [
    {
      id: 'elog_seed_1',
      messageId: 'seed-msg-apt-1',
      from: 'FNB Payment Notification <inContact@fnb.co.za>',
      to: 'zvarivadzat@gmail.com',
      subject: 'FNB :-) R6,500.00 paid Ref: APT01',
      date: `${m2}-01T08:05:00.000Z`,
      snippet: 'FNB :-) R6,500.00 paid to cheque a/c..4821 @ EFT Credit. Reference: APT01. Avail bal R42,100.00.',
      detectedAmount: 6500,
      detectedReference: 'APT01',
      status: 'matched',
      matchedRoomId: 'room_apt_1',
      paymentId: 'pay_seed_30',
      processedAt: `${m2}-01T08:06:00.000Z`,
    },
    {
      id: 'elog_seed_2',
      messageId: 'seed-msg-sd-01',
      from: 'FNB Payment Notification <inContact@fnb.co.za>',
      to: 'zvarivadzat@gmail.com',
      subject: 'FNB :-) R2,500.00 paid Ref: SD01',
      date: `${m2}-02T08:30:00.000Z`,
      snippet: 'FNB :-) R2,500.00 paid to cheque a/c..4821. Reference: SD01 (Thabo Mokoena).',
      detectedAmount: 2500,
      detectedReference: 'SD01',
      status: 'matched',
      matchedRoomId: 'room_h1_1',
      paymentId: 'pay_seed_26',
      processedAt: `${m2}-02T08:31:00.000Z`,
    },
    {
      id: 'elog_seed_3',
      messageId: 'seed-msg-unmatched-1',
      from: 'Capitec Bank <notifications@capitecbank.co.za>',
      to: 'zvarivadzat@gmail.com',
      subject: 'Capitec: Payment Received R 2,400.00',
      date: `${m2}-05T14:22:00.000Z`,
      snippet: 'Dear Client, a payment of R 2,400.00 has been received into your account. Reference: RENT DEC. Please verify which room paid.',
      detectedAmount: 2400,
      detectedReference: 'RENT DEC',
      status: 'unmatched',
      matchedRoomId: null,
      paymentId: null,
      processedAt: `${m2}-05T14:25:00.000Z`,
    },
  ];

  return {
    version: 1,
    settings: {
      ownerName: 'Zvarivadza Properties',
      currencySymbol: 'R',
      currencyCode: 'ZAR',
      dueDayOfMonth: 5,
      email: {
        address: 'zvarivadzat@gmail.com',
        imapHost: 'imap.gmail.com',
        imapPort: 993,
        appPassword: '',
        folder: 'INBOX',
        lookbackDays: 45,
        autoSyncEnabled: false,
        autoSyncIntervalMinutes: 15,
        lastSyncAt: null,
        lastSyncStatus: 'Not synced yet — add Gmail App Password in Settings or use Simulator',
      },
    },
    properties,
    rooms,
    monthlyRecords,
    payments,
    emailLogs,
  };
}

function readDB() {
  ensureDirs();
  if (!fs.existsSync(DB_PATH)) {
    const seed = buildSeedData();
    writeDB(seed);
    return seed;
  }
  const raw = fs.readFileSync(DB_PATH, 'utf8');
  return JSON.parse(raw);
}

function writeDB(db) {
  ensureDirs();
  const tmpPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpPath, DB_PATH);
}

function createBackup(label = 'auto') {
  ensureDirs();
  if (!fs.existsSync(DB_PATH)) return null;
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = `rental-db-${label}-${stamp}.json`;
  const dest = path.join(BACKUP_DIR, filename);
  fs.copyFileSync(DB_PATH, dest);

  // Keep only the latest 15 backups
  const files = fs.readdirSync(BACKUP_DIR)
    .filter((f) => f.endsWith('.json'))
    .sort();
  while (files.length > 15) {
    const oldest = files.shift();
    try {
      fs.unlinkSync(path.join(BACKUP_DIR, oldest));
    } catch (_) {
      // ignore cleanup error
    }
  }
  return filename;
}

function resetToSeedData() {
  createBackup('before-reset');
  const seed = buildSeedData();
  writeDB(seed);
  return seed;
}

module.exports = {
  DB_PATH,
  readDB,
  writeDB,
  createBackup,
  resetToSeedData,
  buildSeedData,
  createId,
  getCurrentMonth,
};
