const { getCurrentMonth } = require('./db');

/**
 * Generates an inclusive list of YYYY-MM strings from startMonth to endMonth.
 */
function listMonthsBetween(startMonth, endMonth) {
  if (!startMonth || !endMonth) return [];
  const [sy, sm] = startMonth.split('-').map(Number);
  const [ey, em] = endMonth.split('-').map(Number);
  const result = [];
  let y = sy;
  let m = sm;
  while (y < ey || (y === ey && m <= em)) {
    result.push(`${y}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    if (result.length > 120) break; // safety cap (10 years)
  }
  return result;
}

/**
 * Ensures monthly billing records exist for every room up to the target month
 * (default: current calendar month).
 * Crucially:
 * - If a room is currently Vacant (`room.occupied === false`), any newly created
 *   monthly record has `occupied: false` and `rentDue: 0` so outstanding balances
 *   NEVER increase for vacant months.
 * - Existing monthly records are never overwritten automatically, preserving
 *   historical occupancy and rent rates.
 */
function ensureMonthlyRecordsUpTo(db, targetMonth = getCurrentMonth()) {
  let changed = false;

  // Determine earliest existing month in the DB (or targetMonth if empty)
  const existingMonths = db.monthlyRecords.map((r) => r.month).sort();
  const earliestMonth = existingMonths.length > 0 ? existingMonths[0] : targetMonth;
  const endMonth = targetMonth > (existingMonths[existingMonths.length - 1] || '')
    ? targetMonth
    : existingMonths[existingMonths.length - 1] || targetMonth;

  const index = new Set(db.monthlyRecords.map((r) => `${r.roomId}_${r.month}`));

  // Ensure every room has a record for targetMonth and any gap months after its last recorded month
  for (const room of db.rooms) {
    const roomRecords = db.monthlyRecords
      .filter((r) => r.roomId === room.id)
      .sort((a, b) => a.month.localeCompare(b.month));

    const startForRoom = roomRecords.length > 0 ? roomRecords[0].month : targetMonth;
    const monthsToEnsure = listMonthsBetween(
      startForRoom <= targetMonth ? startForRoom : targetMonth,
      endMonth
    );

    for (const month of monthsToEnsure) {
      const key = `${room.id}_${month}`;
      if (!index.has(key)) {
        // For months >= currentMonth (or brand new rooms), use room's current occupied flag.
        // For past gap months before a newly added room existed, mark vacant (rentDue: 0).
        const isPastBeforeRoom = roomRecords.length === 0 && month < targetMonth;
        const occupied = isPastBeforeRoom ? false : Boolean(room.occupied);
        db.monthlyRecords.push({
          id: key,
          roomId: room.id,
          month,
          occupied,
          rentDue: occupied ? Number(room.monthlyRent || 0) : 0,
          note: occupied ? '' : 'Vacant — not billed',
        });
        index.add(key);
        changed = true;
      }
    }
  }

  return changed;
}

/**
 * Returns all distinct months known in the database, sorted descending (newest first),
 * always including the current calendar month.
 */
function getAvailableMonths(db) {
  const set = new Set([getCurrentMonth()]);
  for (const r of db.monthlyRecords) set.add(r.month);
  for (const p of db.payments) {
    if (p.billingMonth) set.add(p.billingMonth);
  }
  return Array.from(set).sort((a, b) => b.localeCompare(a));
}

/**
 * Computes the complete financial summary for a single room, including:
 * - Cumulative total charged (ONLY from occupied months)
 * - Cumulative total paid (all payments linked to this room)
 * - Cumulative outstanding balance (never increases during vacant months!)
 * - Credit / overpayment (if totalPaid > totalCharged)
 * - Selected month status (occupied/vacant, monthRentDue, monthPaid, monthBalance, status)
 * - Full month-by-month ledger with running balance
 */
function computeRoomSummary(db, room, selectedMonth = getCurrentMonth()) {
  const roomRecords = db.monthlyRecords
    .filter((r) => r.roomId === room.id)
    .sort((a, b) => a.month.localeCompare(b.month));

  const roomPayments = db.payments
    .filter((p) => p.roomId === room.id)
    .sort((a, b) => (a.date || '').localeCompare(b.date || ''));

  const paymentsByMonth = new Map();
  let totalPaid = 0;
  for (const p of roomPayments) {
    const amt = Number(p.amount || 0);
    totalPaid += amt;
    const m = p.billingMonth || (p.date ? p.date.slice(0, 7) : selectedMonth);
    paymentsByMonth.set(m, (paymentsByMonth.get(m) || 0) + amt);
  }

  let totalCharged = 0;
  let runningCharged = 0;
  let runningPaid = 0;

  const monthlyLedger = roomRecords.map((rec) => {
    const rentDue = rec.occupied ? Number(rec.rentDue || 0) : 0;
    const paidInMonth = Number(paymentsByMonth.get(rec.month) || 0);
    totalCharged += rentDue;
    runningCharged += rentDue;
    runningPaid += paidInMonth;

    const runningNet = runningCharged - runningPaid; // > 0 means owes money, < 0 means credit
    const monthDiff = rentDue - paidInMonth;

    let status = 'unpaid';
    if (!rec.occupied) {
      status = paidInMonth > 0 ? 'vacant_paid' : 'vacant';
    } else if (rentDue === 0 || paidInMonth >= rentDue) {
      status = paidInMonth > rentDue ? 'credit' : 'paid';
    } else if (paidInMonth > 0) {
      status = 'partial';
    } else {
      status = 'unpaid';
    }

    return {
      id: rec.id,
      month: rec.month,
      occupied: Boolean(rec.occupied),
      rentDue,
      paidInMonth,
      monthBalance: Math.max(0, monthDiff),
      runningOutstanding: Math.max(0, runningNet),
      runningCredit: Math.max(0, -runningNet),
      status,
      note: rec.note || '',
    };
  });

  // Include any payments whose billingMonth didn't have a monthlyRecord yet
  const netBalance = totalCharged - totalPaid;
  const outstandingBalance = Math.max(0, Number(netBalance.toFixed(2)));
  const creditBalance = Math.max(0, Number((-netBalance).toFixed(2)));

  const currentMonthEntry = monthlyLedger.find((m) => m.month === selectedMonth) || {
    month: selectedMonth,
    occupied: Boolean(room.occupied),
    rentDue: room.occupied ? Number(room.monthlyRent || 0) : 0,
    paidInMonth: Number(paymentsByMonth.get(selectedMonth) || 0),
    monthBalance: room.occupied
      ? Math.max(0, Number(room.monthlyRent || 0) - Number(paymentsByMonth.get(selectedMonth) || 0))
      : 0,
    runningOutstanding: outstandingBalance,
    runningCredit: creditBalance,
    status: room.occupied ? 'unpaid' : 'vacant',
    note: '',
  };

  // Refine current month status when prior credit already covers this month
  let effectiveMonthStatus = currentMonthEntry.status;
  if (currentMonthEntry.occupied && outstandingBalance === 0 && currentMonthEntry.rentDue > 0) {
    effectiveMonthStatus = creditBalance > 0 ? 'credit' : 'paid';
  }

  return {
    ...room,
    selectedMonth,
    monthOccupied: currentMonthEntry.occupied,
    monthRentDue: currentMonthEntry.rentDue,
    monthPaid: currentMonthEntry.paidInMonth,
    monthBalance: currentMonthEntry.monthBalance,
    monthStatus: effectiveMonthStatus,
    totalCharged: Number(totalCharged.toFixed(2)),
    totalPaid: Number(totalPaid.toFixed(2)),
    outstandingBalance,
    creditBalance,
    paymentCount: roomPayments.length,
    lastPaymentDate: roomPayments.length > 0 ? roomPayments[roomPayments.length - 1].date : null,
    monthlyLedger: monthlyLedger.reverse(), // newest month first for UI display
  };
}

/**
 * Computes full property summary including all its rooms and aggregate metrics.
 */
function computePropertySummary(db, property, selectedMonth = getCurrentMonth()) {
  const rooms = db.rooms
    .filter((r) => r.propertyId === property.id)
    .map((r) => computeRoomSummary(db, r, selectedMonth));

  const totalRooms = rooms.length;
  const occupiedRooms = rooms.filter((r) => r.monthOccupied).length;
  const vacantRooms = totalRooms - occupiedRooms;
  const monthExpected = rooms.reduce((sum, r) => sum + r.monthRentDue, 0);
  const monthCollected = rooms.reduce((sum, r) => sum + r.monthPaid, 0);
  const totalOutstanding = rooms.reduce((sum, r) => sum + r.outstandingBalance, 0);
  const totalCredit = rooms.reduce((sum, r) => sum + r.creditBalance, 0);
  const paidRoomsCount = rooms.filter((r) => r.monthOccupied && (r.monthStatus === 'paid' || r.monthStatus === 'credit')).length;
  const unpaidOrPartialCount = rooms.filter((r) => r.monthOccupied && (r.monthStatus === 'unpaid' || r.monthStatus === 'partial')).length;

  return {
    ...property,
    selectedMonth,
    totalRooms,
    occupiedRooms,
    vacantRooms,
    occupancyRate: totalRooms > 0 ? Math.round((occupiedRooms / totalRooms) * 100) : 0,
    monthExpected: Number(monthExpected.toFixed(2)),
    monthCollected: Number(monthCollected.toFixed(2)),
    collectionRate: monthExpected > 0 ? Math.min(100, Math.round((monthCollected / monthExpected) * 100)) : 0,
    totalOutstanding: Number(totalOutstanding.toFixed(2)),
    totalCredit: Number(totalCredit.toFixed(2)),
    paidRoomsCount,
    unpaidOrPartialCount,
    rooms,
  };
}

/**
 * Computes portfolio-wide dashboard summary across all properties.
 */
function computeDashboardSummary(db, selectedMonth = getCurrentMonth()) {
  const properties = db.properties.map((p) => computePropertySummary(db, p, selectedMonth));

  const totals = {
    selectedMonth,
    totalProperties: properties.length,
    totalRooms: properties.reduce((s, p) => s + p.totalRooms, 0),
    occupiedRooms: properties.reduce((s, p) => s + p.occupiedRooms, 0),
    vacantRooms: properties.reduce((s, p) => s + p.vacantRooms, 0),
    monthExpected: Number(properties.reduce((s, p) => s + p.monthExpected, 0).toFixed(2)),
    monthCollected: Number(properties.reduce((s, p) => s + p.monthCollected, 0).toFixed(2)),
    totalOutstanding: Number(properties.reduce((s, p) => s + p.totalOutstanding, 0).toFixed(2)),
    totalCredit: Number(properties.reduce((s, p) => s + p.totalCredit, 0).toFixed(2)),
    unmatchedEmailsCount: db.emailLogs.filter((e) => e.status === 'unmatched').length,
  };

  totals.occupancyRate = totals.totalRooms > 0
    ? Math.round((totals.occupiedRooms / totals.totalRooms) * 100)
    : 0;
  totals.collectionRate = totals.monthExpected > 0
    ? Math.min(100, Math.round((totals.monthCollected / totals.monthExpected) * 100))
    : 0;

  // Flatten rooms with property names for quick overdue & vacant lists
  const allRooms = [];
  for (const prop of properties) {
    for (const room of prop.rooms) {
      allRooms.push({
        ...room,
        propertyName: prop.name,
        propertyType: prop.type,
      });
    }
  }

  const overdueRooms = allRooms
    .filter((r) => r.outstandingBalance > 0)
    .sort((a, b) => b.outstandingBalance - a.outstandingBalance);

  const recentPayments = [...db.payments]
    .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || ''))
    .slice(0, 10)
    .map((p) => {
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

  return {
    totals,
    availableMonths: getAvailableMonths(db),
    properties,
    overdueRooms,
    recentPayments,
    emailStatus: {
      address: db.settings.email.address,
      configured: Boolean(db.settings.email.appPassword),
      lastSyncAt: db.settings.email.lastSyncAt,
      lastSyncStatus: db.settings.email.lastSyncStatus,
    },
  };
}

module.exports = {
  listMonthsBetween,
  ensureMonthlyRecordsUpTo,
  getAvailableMonths,
  computeRoomSummary,
  computePropertySummary,
  computeDashboardSummary,
};
