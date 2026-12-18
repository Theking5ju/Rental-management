(async function () {
  const roomId = App.getQueryParam('id');
  const selectedMonth = App.getQueryParam('month') || App.getCurrentMonth();
  let roomData = null;

  if (!roomId) {
    window.location.href = '/properties.html';
    return;
  }

  await App.renderSidebar('properties');

  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => App.closeModal(btn.dataset.closeModal));
  });

  document.getElementById('btn-record-payment').addEventListener('click', () => {
    if (!roomData) return;
    const r = roomData.room;
    document.getElementById('pay-amount').value = r.outstandingBalance > 0 ? r.outstandingBalance : r.monthlyRent;
    document.getElementById('pay-date').value = new Date().toISOString().slice(0, 10);
    document.getElementById('pay-month').value = selectedMonth;
    document.getElementById('pay-method').value = 'cash';
    document.getElementById('pay-ref').value = r.referenceCode;
    document.getElementById('pay-notes').value = '';
    App.openModal('pay-modal');
  });

  document.getElementById('pay-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await App.api('/api/payments', {
        method: 'POST',
        body: {
          roomId,
          amount: Number(document.getElementById('pay-amount').value),
          date: document.getElementById('pay-date').value,
          billingMonth: document.getElementById('pay-month').value,
          reference: document.getElementById('pay-ref').value,
          paymentMethod: document.getElementById('pay-method').value,
          notes: document.getElementById('pay-notes').value,
          source: 'manual',
        },
      });
      App.closeModal('pay-modal');
      App.toast('Payment saved!');
      await loadRoom();
    } catch (err) {
      App.toast(err.message, 'error');
    }
  });

  document.getElementById('btn-edit-room').addEventListener('click', () => {
    if (!roomData) return;
    const r = roomData.room;
    document.getElementById('er-name').value = r.name;
    document.getElementById('er-ref').value = r.referenceCode;
    document.getElementById('er-rent').value = r.monthlyRent;
    document.getElementById('er-occupied').value = String(Boolean(r.occupied));
    document.getElementById('er-tenant').value = r.tenantName || '';
    document.getElementById('er-phone').value = r.tenantPhone || '';
    document.getElementById('er-aliases').value = (r.referenceAliases || []).join(', ');
    document.getElementById('er-notes').value = r.notes || '';
    App.openModal('edit-room-modal');
  });

  document.getElementById('edit-room-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await App.api(`/api/rooms/${encodeURIComponent(roomId)}`, {
        method: 'PUT',
        body: {
          name: document.getElementById('er-name').value,
          referenceCode: document.getElementById('er-ref').value,
          monthlyRent: Number(document.getElementById('er-rent').value || 0),
          occupied: document.getElementById('er-occupied').value === 'true',
          tenantName: document.getElementById('er-tenant').value,
          tenantPhone: document.getElementById('er-phone').value,
          referenceAliases: document.getElementById('er-aliases').value,
          notes: document.getElementById('er-notes').value,
          month: selectedMonth,
        },
      });
      App.closeModal('edit-room-modal');
      App.toast('Room updated.');
      await loadRoom();
    } catch (err) {
      App.toast(err.message, 'error');
    }
  });

  document.getElementById('btn-delete-room').addEventListener('click', async () => {
    if (!roomData) return;
    if (!confirm(`Delete ${roomData.room.name} and its payment history? A backup will be saved first.`)) return;
    try {
      await App.api(`/api/rooms/${encodeURIComponent(roomId)}`, { method: 'DELETE' });
      window.location.href = `/property.html?id=${encodeURIComponent(roomData.property.id)}`;
    } catch (err) {
      App.toast(err.message, 'error');
    }
  });

  document.getElementById('btn-copy-instructions').addEventListener('click', async () => {
    const text = document.getElementById('payment-instructions-box').textContent;
    try {
      await navigator.clipboard.writeText(text);
      App.toast('Payment instructions copied to clipboard!');
    } catch (_) {
      App.toast('Copy failed — you can select and copy the box manually.', 'info');
    }
  });

  async function loadRoom() {
    try {
      const data = await App.api(`/api/rooms/${encodeURIComponent(roomId)}?month=${encodeURIComponent(selectedMonth)}`);
      roomData = data;
      const { property, room, payments, emailAddress, ownerName } = data;

      document.title = `${property.name} · ${room.name} — Rental Property Manager`;
      document.getElementById('room-page-title').textContent = `${property.name} — ${room.name}`;
      document.getElementById('room-page-subtitle').textContent =
        `${room.tenantName ? `Tenant: ${room.tenantName}` : 'No tenant assigned'}${room.tenantPhone ? ` · ${room.tenantPhone}` : ''} · Payment Reference: ${room.referenceCode}`;

      const propLink = document.getElementById('crumb-property-link');
      propLink.textContent = property.name;
      propLink.href = `/property.html?id=${encodeURIComponent(property.id)}&month=${encodeURIComponent(selectedMonth)}`;
      document.getElementById('crumb-room-name').textContent = room.name;

      // KPI cards
      document.getElementById('rstat-occupancy-wrap').innerHTML = room.occupied
        ? '<span class="badge badge-paid" style="font-size:14px;padding:6px 12px;">Occupied</span>'
        : '<span class="badge badge-vacant" style="font-size:14px;padding:6px 12px;">Vacant (Not Billed)</span>';
      document.getElementById('rstat-tenant').textContent = room.tenantName
        ? `Tenant: ${room.tenantName}${room.tenantPhone ? ` (${room.tenantPhone})` : ''}`
        : 'Currently unoccupied';

      document.getElementById('rstat-rent').textContent = App.formatZAR(room.monthlyRent);
      document.getElementById('rstat-ref').textContent = room.referenceCode;
      document.getElementById('rstat-paid').textContent = App.formatZAR(room.totalPaid);
      document.getElementById('rstat-charged').textContent = `Total billed (occupied months): ${App.formatZAR(room.totalCharged)}`;

      const balEl = document.getElementById('rstat-balance');
      if (room.outstandingBalance > 0) {
        balEl.textContent = App.formatZAR(room.outstandingBalance);
        balEl.className = 'stat-value text-danger';
        document.getElementById('rstat-balance-meta').textContent = 'Unpaid across occupied months';
      } else if (room.creditBalance > 0) {
        balEl.textContent = `+${App.formatZAR(room.creditBalance)}`;
        balEl.className = 'stat-value text-brand';
        document.getElementById('rstat-balance-meta').textContent = 'Account is in credit';
      } else {
        balEl.textContent = 'R 0.00';
        balEl.className = 'stat-value text-brand';
        document.getElementById('rstat-balance-meta').textContent = 'Fully settled';
      }

      // Tenant payment instructions box
      const instructionText = [
        `Rent Payment Instructions — ${ownerName}`,
        `Property / Unit: ${property.name} — ${room.name}`,
        `Monthly Rent: ${App.formatZAR(room.monthlyRent)}`,
        `Required Payment Reference: ${room.referenceCode}`,
        `Send Proof of Payment Email to: ${emailAddress}`,
        ``,
        `IMPORTANT: Always include "${room.referenceCode}" in your bank payment reference so your payment is automatically recorded on your account.`,
      ].join('\n');
      document.getElementById('payment-instructions-box').textContent = instructionText;

      // Month-by-month ledger table
      const ledgerTbody = document.getElementById('monthly-ledger-tbody');
      if (room.monthlyLedger.length === 0) {
        ledgerTbody.innerHTML = `<tr><td colspan="6" class="empty-state">No monthly records yet.</td></tr>`;
      } else {
        ledgerTbody.innerHTML = room.monthlyLedger
          .map(
            (m) => `
          <tr class="${m.occupied ? '' : 'row-vacant'}">
            <td class="fw-600">${App.formatMonthLabel(m.month)}</td>
            <td>
              <label class="occupancy-toggle-wrap">
                <span class="toggle-switch">
                  <input type="checkbox" class="month-occ-toggle" data-month="${m.month}" ${m.occupied ? 'checked' : ''} />
                  <span class="toggle-slider"></span>
                </span>
                <span class="occupancy-label ${m.occupied ? 'is-occupied' : 'is-vacant'}">
                  ${m.occupied ? 'Occupied' : 'Vacant'}
                </span>
              </label>
            </td>
            <td class="text-right ${m.occupied ? 'fw-600' : 'text-muted'}">${App.formatZAR(m.rentDue)}</td>
            <td class="text-right ${m.paidInMonth > 0 ? 'fw-600 text-brand' : 'text-muted'}">${App.formatZAR(m.paidInMonth)}</td>
            <td>${App.statusBadge(m.status)}</td>
            <td class="text-right fw-700 ${m.runningOutstanding > 0 ? 'text-danger' : 'text-brand'}">
              ${m.runningOutstanding > 0 ? App.formatZAR(m.runningOutstanding) : m.runningCredit > 0 ? `+${App.formatZAR(m.runningCredit)}` : 'R 0.00'}
            </td>
          </tr>
        `
          )
          .join('');

        document.querySelectorAll('.month-occ-toggle').forEach((toggle) => {
          toggle.addEventListener('change', async () => {
            const targetMonth = toggle.dataset.month;
            const occupied = toggle.checked;
            toggle.disabled = true;
            try {
              const res = await App.api(`/api/rooms/${encodeURIComponent(roomId)}/occupancy`, {
                method: 'PATCH',
                body: { month: targetMonth, occupied },
              });
              App.toast(res.message);
              await loadRoom();
            } catch (err) {
              toggle.checked = !occupied;
              App.toast(err.message, 'error');
            } finally {
              toggle.disabled = false;
            }
          });
        });
      }

      // Payments history table
      const payTbody = document.getElementById('room-payments-tbody');
      if (payments.length === 0) {
        payTbody.innerHTML = `<tr><td colspan="5" class="empty-state">No payments recorded for this room yet.</td></tr>`;
      } else {
        payTbody.innerHTML = payments
          .map(
            (p) => `
          <tr>
            <td class="text-sm">${App.formatDate(p.date)}</td>
            <td class="text-sm">${App.formatMonthLabel(p.billingMonth)}</td>
            <td>
              ${App.sourceBadge(p.source, p.paymentMethod)}
              ${p.notes ? `<div class="text-xs text-muted" style="margin-top:2px;">${App.escapeHtml(p.notes)}</div>` : ''}
            </td>
            <td class="text-right fw-700 text-brand">${App.formatZAR(p.amount)}</td>
            <td class="text-right">
              <button class="btn btn-sm btn-danger-soft btn-del-pay" data-id="${App.escapeHtml(p.id)}">Remove</button>
            </td>
          </tr>
        `
          )
          .join('');

        document.querySelectorAll('.btn-del-pay').forEach((btn) => {
          btn.addEventListener('click', async () => {
            if (!confirm('Remove this payment record? The room balance will recalculate immediately.')) return;
            try {
              await App.api(`/api/payments/${encodeURIComponent(btn.dataset.id)}`, { method: 'DELETE' });
              App.toast('Payment removed.');
              await loadRoom();
            } catch (err) {
              App.toast(err.message, 'error');
            }
          });
        });
      }
    } catch (err) {
      App.toast(err.message, 'error');
    }
  }

  loadRoom();
})();
