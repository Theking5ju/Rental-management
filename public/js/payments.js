(async function () {
  let allRooms = [];
  let currentPayments = [];

  await App.renderSidebar('payments');

  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => App.closeModal(btn.dataset.closeModal));
  });

  const searchInput = document.getElementById('filter-search');
  const propSelect = document.getElementById('filter-property');
  const monthSelect = document.getElementById('filter-month');
  const sourceSelect = document.getElementById('filter-source');

  [propSelect, monthSelect, sourceSelect].forEach((el) => el.addEventListener('change', loadPayments));
  let searchTimer = null;
  searchInput.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(loadPayments, 220);
  });

  const rpRoomSelect = document.getElementById('rp-room');
  rpRoomSelect.addEventListener('change', () => {
    const r = allRooms.find((x) => x.id === rpRoomSelect.value);
    if (r) {
      document.getElementById('rp-ref').value = r.referenceCode;
      document.getElementById('rp-amount').value = r.outstandingBalance > 0 ? r.outstandingBalance : r.monthlyRent;
    }
  });

  function openNewPaymentModal() {
    document.getElementById('rp-date').value = new Date().toISOString().slice(0, 10);
    document.getElementById('rp-month').value = App.getCurrentMonth();
    document.getElementById('rp-method').value = 'cash';
    document.getElementById('rp-notes').value = '';
    if (allRooms.length > 0) {
      rpRoomSelect.dispatchEvent(new Event('change'));
    }
    App.openModal('record-pay-modal');
  }

  document.getElementById('btn-new-payment').addEventListener('click', openNewPaymentModal);

  document.getElementById('record-pay-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await App.api('/api/payments', {
        method: 'POST',
        body: {
          roomId: rpRoomSelect.value,
          amount: Number(document.getElementById('rp-amount').value),
          date: document.getElementById('rp-date').value,
          billingMonth: document.getElementById('rp-month').value,
          reference: document.getElementById('rp-ref').value,
          paymentMethod: document.getElementById('rp-method').value,
          notes: document.getElementById('rp-notes').value,
          source: 'manual',
        },
      });
      App.closeModal('record-pay-modal');
      App.toast('Payment recorded successfully!');
      await loadPayments();
    } catch (err) {
      App.toast(err.message, 'error');
    }
  });

  document.getElementById('btn-export-csv').addEventListener('click', () => {
    if (currentPayments.length === 0) {
      App.toast('No payments to export.', 'info');
      return;
    }
    const headers = ['Date', 'Property', 'Room', 'Tenant', 'Reference', 'Billing Month', 'Source', 'Method', 'Amount (ZAR)', 'Notes'];
    const rows = currentPayments.map((p) => [
      p.date,
      p.propertyName,
      p.roomName,
      p.tenantName || '',
      p.reference || '',
      p.billingMonth || '',
      p.source || 'manual',
      p.paymentMethod || (p.source === 'email' ? 'eft' : 'manual'),
      Number(p.amount || 0).toFixed(2),
      p.notes || '',
    ]);
    const csv = [headers, ...rows]
      .map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rental-payments-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  });

  async function initFilters() {
    const [propsData, roomsData] = await Promise.all([
      App.api('/api/properties'),
      App.api('/api/rooms'),
    ]);

    allRooms = roomsData.rooms;

    propSelect.innerHTML =
      '<option value="">All Properties</option>' +
      propsData.properties
        .map((p) => `<option value="${App.escapeHtml(p.id)}">${App.escapeHtml(p.name)}</option>`)
        .join('');

    monthSelect.innerHTML =
      '<option value="">All Months</option>' +
      propsData.availableMonths
        .map((m) => `<option value="${m}">${App.formatMonthLabel(m)}</option>`)
        .join('');

    rpRoomSelect.innerHTML = allRooms
      .map(
        (r) =>
          `<option value="${App.escapeHtml(r.id)}">${App.escapeHtml(r.propertyName)} — ${App.escapeHtml(r.name)} (${App.escapeHtml(r.referenceCode)})${
            r.outstandingBalance > 0 ? ` · Owes ${App.formatZAR(r.outstandingBalance)}` : ''
          }</option>`
      )
      .join('');
  }

  async function loadPayments() {
    try {
      const params = new URLSearchParams();
      if (propSelect.value) params.set('propertyId', propSelect.value);
      if (monthSelect.value) params.set('month', monthSelect.value);
      if (sourceSelect.value) params.set('source', sourceSelect.value);
      if (searchInput.value.trim()) params.set('search', searchInput.value.trim());

      const data = await App.api(`/api/payments?${params.toString()}`);
      currentPayments = data.payments;

      document.getElementById('pay-stat-total').textContent = App.formatZAR(data.stats.totalAmount);
      document.getElementById('pay-stat-count').textContent = `${data.stats.count} payment(s) shown`;
      document.getElementById('pay-stat-email').textContent = data.stats.emailCount;
      document.getElementById('pay-stat-manual').textContent = data.stats.manualCount;

      const tbody = document.getElementById('payments-tbody');
      if (data.payments.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" class="empty-state">No payments match your filter.</td></tr>`;
        return;
      }

      tbody.innerHTML = data.payments
        .map(
          (p) => `
        <tr>
          <td class="text-sm fw-600">${App.formatDate(p.date)}</td>
          <td>
            <a href="/room.html?id=${encodeURIComponent(p.roomId)}" class="fw-700">
              ${App.escapeHtml(p.propertyName)} · ${App.escapeHtml(p.roomName)}
            </a>
            <div class="text-xs text-muted">${App.escapeHtml(p.tenantName || 'No tenant name')}</div>
          </td>
          <td><span class="ref-code">${App.escapeHtml(p.reference)}</span></td>
          <td class="text-sm">${App.formatMonthLabel(p.billingMonth)}</td>
          <td>
            ${App.sourceBadge(p.source, p.paymentMethod)}
            <div class="text-xs text-muted" style="margin-top:3px;max-width:340px;">
              ${App.escapeHtml(p.emailSubject || p.notes || '')}
            </div>
          </td>
          <td class="text-right fw-700 text-brand">${App.formatZAR(p.amount)}</td>
          <td class="text-right">
            <button class="btn btn-sm btn-danger-soft btn-del-pay" data-id="${App.escapeHtml(p.id)}">Delete</button>
          </td>
        </tr>
      `
        )
        .join('');

      document.querySelectorAll('.btn-del-pay').forEach((btn) => {
        btn.addEventListener('click', async () => {
          if (!confirm('Delete this payment? The room balance will recalculate immediately.')) return;
          try {
            await App.api(`/api/payments/${encodeURIComponent(btn.dataset.id)}`, { method: 'DELETE' });
            App.toast('Payment deleted.');
            await loadPayments();
          } catch (err) {
            App.toast(err.message, 'error');
          }
        });
      });
    } catch (err) {
      App.toast(err.message, 'error');
    }
  }

  await initFilters();
  await loadPayments();

  if (App.getQueryParam('action') === 'new') {
    openNewPaymentModal();
  }
})();
