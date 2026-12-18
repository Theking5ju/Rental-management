(async function () {
  const propertyId = App.getQueryParam('id');
  let selectedMonth = App.getQueryParam('month') || App.getCurrentMonth();
  let currentProperty = null;

  if (!propertyId) {
    window.location.href = '/properties.html';
    return;
  }

  await App.renderSidebar('property');

  const monthSelect = document.getElementById('month-selector');
  monthSelect.addEventListener('change', () => {
    selectedMonth = monthSelect.value;
    loadProperty();
  });

  document.getElementById('filter-occupancy').addEventListener('change', renderRoomsTable);

  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => App.closeModal(btn.dataset.closeModal));
  });

  function suggestNextRef(property) {
    let prefix = '';
    let maxNum = 0;
    for (const r of property.rooms || []) {
      const m = String(r.referenceCode || '').toUpperCase().match(/^([A-Z]{2,6})[\s\-_]*0*([0-9]+)$/);
      if (m) {
        if (!prefix) prefix = m[1];
        const n = Number(m[2]);
        if (n > maxNum) maxNum = n;
      }
    }
    if (!prefix) {
      if (property.type === 'apartment') {
        prefix = 'APT';
      } else {
        const up = String(property.name || '').toUpperCase();
        if (up.includes('SNELL')) prefix = 'SD';
        else if (up.includes('DUNN')) prefix = 'DN';
        else {
          const words = up.replace(/[^A-Z0-9\s]/g, '').split(/\s+/).filter(Boolean);
          prefix = words.length >= 2 ? words[0][0] + words[1][0] : (words[0] || 'RM').slice(0, 2);
        }
      }
    }
    const nextNum = Math.max(maxNum + 1, (property.rooms || []).length + 1);
    return { nextNum, refCode: `${prefix}${String(nextNum).padStart(2, '0')}` };
  }

  document.getElementById('btn-add-room').addEventListener('click', () => {
    if (!currentProperty) return;
    const { nextNum, refCode } = suggestNextRef(currentProperty);
    document.getElementById('room-modal-title').textContent = `Add Room to ${currentProperty.name}`;
    document.getElementById('room-id').value = '';
    document.getElementById('room-name').value = currentProperty.type === 'apartment' ? `Unit ${nextNum}` : `Room ${nextNum}`;
    document.getElementById('room-ref').value = refCode;
    document.getElementById('room-rent').value = currentProperty.type === 'apartment' ? 6500 : 2500;
    document.getElementById('room-occupied').value = 'true';
    document.getElementById('room-tenant').value = '';
    document.getElementById('room-phone').value = '';
    document.getElementById('room-aliases').value = '';
    document.getElementById('room-notes').value = '';
    App.openModal('room-modal');
  });

  document.getElementById('room-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const roomId = document.getElementById('room-id').value;
    const payload = {
      name: document.getElementById('room-name').value,
      referenceCode: document.getElementById('room-ref').value,
      monthlyRent: Number(document.getElementById('room-rent').value || 0),
      occupied: document.getElementById('room-occupied').value === 'true',
      tenantName: document.getElementById('room-tenant').value,
      tenantPhone: document.getElementById('room-phone').value,
      referenceAliases: document.getElementById('room-aliases').value,
      notes: document.getElementById('room-notes').value,
      month: selectedMonth,
    };

    try {
      if (roomId) {
        await App.api(`/api/rooms/${encodeURIComponent(roomId)}`, { method: 'PUT', body: payload });
        App.toast('Room updated successfully.');
      } else {
        await App.api(`/api/properties/${encodeURIComponent(propertyId)}/rooms`, { method: 'POST', body: payload });
        App.toast('Room added!');
      }
      App.closeModal('room-modal');
      await loadProperty();
      await App.renderSidebar('property');
    } catch (err) {
      App.toast(err.message, 'error');
    }
  });

  document.getElementById('pay-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await App.api('/api/payments', {
        method: 'POST',
        body: {
          roomId: document.getElementById('pay-room-id').value,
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
      App.toast('Payment recorded and balance updated!');
      await loadProperty();
    } catch (err) {
      App.toast(err.message, 'error');
    }
  });

  async function loadProperty() {
    try {
      const data = await App.api(`/api/properties/${encodeURIComponent(propertyId)}?month=${encodeURIComponent(selectedMonth)}`);
      currentProperty = data.property;
      App.populateMonthSelect(monthSelect, data.availableMonths, data.selectedMonth);

      document.title = `${currentProperty.name} — Rental Property Manager`;
      document.getElementById('property-title').textContent = currentProperty.name;
      document.getElementById('crumb-property-name').textContent = currentProperty.name;
      document.getElementById('property-subtitle').textContent =
        `${currentProperty.type === 'apartment' ? 'Apartment' : 'Rental House'} · ${currentProperty.address || 'No address set'} · Viewing ${App.formatMonthLabel(data.selectedMonth)}`;

      document.getElementById('pstat-occupancy').textContent = `${currentProperty.occupiedRooms} / ${currentProperty.totalRooms}`;
      document.getElementById('pstat-occupancy-meta').textContent = `${currentProperty.vacantRooms} vacant (R 0.00 billed)`;
      document.getElementById('pstat-expected').textContent = App.formatZAR(currentProperty.monthExpected);
      document.getElementById('pstat-collected').textContent = App.formatZAR(currentProperty.monthCollected);
      document.getElementById('pstat-rate').textContent = `${currentProperty.collectionRate}% of billed rent collected`;
      document.getElementById('pstat-outstanding').textContent = App.formatZAR(currentProperty.totalOutstanding);

      document.getElementById('rooms-table-subtitle').textContent =
        `Showing billing for ${App.formatMonthLabel(data.selectedMonth)} · Click any room to open its full ledger`;

      renderRoomsTable();
    } catch (err) {
      App.toast(err.message, 'error');
    }
  }

  function renderRoomsTable() {
    if (!currentProperty) return;
    const filter = document.getElementById('filter-occupancy').value;
    let rooms = currentProperty.rooms;

    if (filter === 'occupied') rooms = rooms.filter((r) => r.monthOccupied);
    if (filter === 'vacant') rooms = rooms.filter((r) => !r.monthOccupied);
    if (filter === 'owing') rooms = rooms.filter((r) => r.outstandingBalance > 0);

    const tbody = document.getElementById('rooms-tbody');
    if (rooms.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" class="empty-state">No rooms match this filter.</td></tr>`;
      return;
    }

    tbody.innerHTML = rooms
      .map(
        (r) => `
      <tr class="${r.monthOccupied ? '' : 'row-vacant'}">
        <td>
          <div class="room-cell-top">
            <a href="/room.html?id=${encodeURIComponent(r.id)}&month=${encodeURIComponent(selectedMonth)}" style="font-weight:700;color:var(--text-primary);font-size:14px;">
              ${App.escapeHtml(r.name)}
            </a>
            <span class="ref-code">${App.escapeHtml(r.referenceCode)}</span>
          </div>
          <div class="text-xs text-muted" style="margin-top:2px;">
            ${r.tenantName ? App.escapeHtml(r.tenantName) : '<em>No tenant</em>'}${r.tenantPhone ? ` · ${App.escapeHtml(r.tenantPhone)}` : ''}
          </div>
        </td>
        <td>
          <label class="occupancy-toggle-wrap" title="Toggle Occupied / Vacant for ${selectedMonth}">
            <span class="toggle-switch">
              <input type="checkbox" class="room-occ-toggle" data-room-id="${App.escapeHtml(r.id)}" ${r.monthOccupied ? 'checked' : ''} />
              <span class="toggle-slider"></span>
            </span>
            <span class="occupancy-label ${r.monthOccupied ? 'is-occupied' : 'is-vacant'}">
              ${r.monthOccupied ? 'Occupied' : 'Vacant'}
            </span>
          </label>
        </td>
        <td class="text-right" style="white-space:nowrap;">
          ${
            r.monthOccupied
              ? `<span class="fw-600">${App.formatZAR(r.monthRentDue)}</span>`
              : `<span class="text-muted">R 0.00</span>${r.monthlyRent > 0 ? `<div class="text-xs text-muted">(${App.formatZAR(r.monthlyRent)})</div>` : ''}`
          }
        </td>
        <td class="text-right fw-600 ${r.monthPaid > 0 ? 'text-brand' : 'text-muted'}" style="white-space:nowrap;">
          ${App.formatZAR(r.monthPaid)}
        </td>
        <td>${App.statusBadge(r.monthStatus)}</td>
        <td class="text-right" style="white-space:nowrap;">
          ${
            r.outstandingBalance > 0
              ? `<span class="fw-700 text-danger">${App.formatZAR(r.outstandingBalance)}</span>`
              : r.creditBalance > 0
              ? `<span class="fw-700 text-brand">+${App.formatZAR(r.creditBalance)}</span>`
              : `<span class="text-muted">R 0.00</span>`
          }
        </td>
        <td class="text-right" style="white-space:nowrap;">
          <div style="display:inline-flex;gap:5px;">
            <button class="btn btn-sm btn-soft btn-pay-room" data-room-id="${App.escapeHtml(r.id)}">Pay</button>
            <button class="btn btn-sm btn-secondary btn-edit-room" data-room-id="${App.escapeHtml(r.id)}">Edit</button>
            <a href="/room.html?id=${encodeURIComponent(r.id)}&month=${encodeURIComponent(selectedMonth)}" class="btn btn-sm btn-secondary">Ledger</a>
          </div>
        </td>
      </tr>
    `
      )
      .join('');

    // Wire up instant Occupied / Vacant toggles
    document.querySelectorAll('.room-occ-toggle').forEach((toggle) => {
      toggle.addEventListener('change', async () => {
        const roomId = toggle.dataset.roomId;
        const occupied = toggle.checked;
        toggle.disabled = true;
        try {
          const res = await App.api(`/api/rooms/${encodeURIComponent(roomId)}/occupancy`, {
            method: 'PATCH',
            body: { month: selectedMonth, occupied },
          });
          App.toast(res.message);
          await loadProperty();
          await App.renderSidebar('property');
        } catch (err) {
          toggle.checked = !occupied;
          App.toast(err.message, 'error');
        } finally {
          toggle.disabled = false;
        }
      });
    });

    // Wire up Quick Pay buttons
    document.querySelectorAll('.btn-pay-room').forEach((btn) => {
      btn.addEventListener('click', () => {
        const r = currentProperty.rooms.find((x) => x.id === btn.dataset.roomId);
        if (!r) return;
        document.getElementById('pay-modal-title').textContent = `Record Payment — ${currentProperty.name} · ${r.name}`;
        document.getElementById('pay-room-id').value = r.id;
        document.getElementById('pay-amount').value = r.outstandingBalance > 0 ? r.outstandingBalance : r.monthlyRent;
        document.getElementById('pay-date').value = new Date().toISOString().slice(0, 10);
        document.getElementById('pay-month').value = selectedMonth;
        document.getElementById('pay-method').value = 'cash';
        document.getElementById('pay-ref').value = r.referenceCode;
        document.getElementById('pay-notes').value = '';
        App.openModal('pay-modal');
      });
    });

    // Wire up Edit Room buttons
    document.querySelectorAll('.btn-edit-room').forEach((btn) => {
      btn.addEventListener('click', () => {
        const r = currentProperty.rooms.find((x) => x.id === btn.dataset.roomId);
        if (!r) return;
        document.getElementById('room-modal-title').textContent = `Edit ${r.name}`;
        document.getElementById('room-id').value = r.id;
        document.getElementById('room-name').value = r.name;
        document.getElementById('room-ref').value = r.referenceCode;
        document.getElementById('room-rent').value = r.monthlyRent;
        document.getElementById('room-occupied').value = String(Boolean(r.monthOccupied));
        document.getElementById('room-tenant').value = r.tenantName || '';
        document.getElementById('room-phone').value = r.tenantPhone || '';
        document.getElementById('room-aliases').value = (r.referenceAliases || []).join(', ');
        document.getElementById('room-notes').value = r.notes || '';
        App.openModal('room-modal');
      });
    });
  }

  loadProperty();
})();
