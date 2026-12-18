(async function () {
  let selectedMonth = App.getQueryParam('month') || App.getCurrentMonth();
  let monthlyRoomsIndex = new Map();

  await App.renderSidebar('monthly');

  const monthSelect = document.getElementById('month-selector');
  monthSelect.addEventListener('change', () => {
    selectedMonth = monthSelect.value;
    loadMonthlySheet();
  });

  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => App.closeModal(btn.dataset.closeModal));
  });

  document.getElementById('btn-open-month').addEventListener('click', () => {
    document.getElementById('new-month-input').value = selectedMonth;
    App.openModal('open-month-modal');
  });

  document.getElementById('open-month-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const month = document.getElementById('new-month-input').value;
    if (!month) return;
    try {
      await App.api('/api/monthly/open', { method: 'POST', body: { month } });
      selectedMonth = month;
      App.closeModal('open-month-modal');
      App.toast(`Opened billing sheet for ${App.formatMonthLabel(month)}.`);
      await loadMonthlySheet();
    } catch (err) {
      App.toast(err.message, 'error');
    }
  });

  document.getElementById('monthly-pay-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await App.api('/api/payments', {
        method: 'POST',
        body: {
          roomId: document.getElementById('mp-room-id').value,
          amount: Number(document.getElementById('mp-amount').value),
          date: document.getElementById('mp-date').value,
          billingMonth: document.getElementById('mp-month').value,
          paymentMethod: document.getElementById('mp-method').value,
          reference: document.getElementById('mp-ref').value,
          notes: document.getElementById('mp-notes').value,
          source: 'manual',
        },
      });
      App.closeModal('monthly-pay-modal');
      App.toast('Manual payment recorded and balance updated!');
      await loadMonthlySheet();
    } catch (err) {
      App.toast(err.message, 'error');
    }
  });

  async function loadMonthlySheet() {
    try {
      const data = await App.api(`/api/monthly?month=${encodeURIComponent(selectedMonth)}`);
      App.populateMonthSelect(monthSelect, data.availableMonths, data.selectedMonth);

      document.getElementById('monthly-subtitle').textContent =
        `${App.formatMonthLabel(data.selectedMonth)} — Toggle any room Vacant so its balance does not increase for this month`;

      document.getElementById('mstat-occ').textContent = `${data.totals.occupiedRooms} / ${data.totals.totalRooms}`;
      document.getElementById('mstat-vac').textContent = `${data.totals.vacantRooms} vacant (R 0.00 billed)`;
      document.getElementById('mstat-expected').textContent = App.formatZAR(data.totals.monthExpected);
      document.getElementById('mstat-collected').textContent = App.formatZAR(data.totals.monthCollected);
      document.getElementById('mstat-rate').textContent = `${data.totals.collectionRate}% of billed rent collected`;
      document.getElementById('mstat-outstanding').textContent = App.formatZAR(data.totals.totalOutstanding);

      monthlyRoomsIndex.clear();
      for (const prop of data.properties) {
        for (const r of prop.rooms) {
          monthlyRoomsIndex.set(r.id, { ...r, propertyName: prop.name });
        }
      }

      const container = document.getElementById('monthly-properties-container');
      container.innerHTML = data.properties
        .map(
          (prop) => `
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">${App.escapeHtml(prop.name)}</h2>
              <p class="card-subtitle">
                ${prop.occupiedRooms}/${prop.totalRooms} Occupied ·
                Billed: <strong>${App.formatZAR(prop.monthExpected)}</strong> ·
                Collected: <strong class="text-brand">${App.formatZAR(prop.monthCollected)}</strong> ·
                Total Outstanding: <strong class="${prop.totalOutstanding > 0 ? 'text-danger' : ''}">${App.formatZAR(prop.totalOutstanding)}</strong>
              </p>
            </div>
            <a href="/property.html?id=${encodeURIComponent(prop.id)}&month=${encodeURIComponent(selectedMonth)}" class="btn btn-sm btn-secondary">
              Manage ${App.escapeHtml(prop.name)} →
            </a>
          </div>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Room & Ref</th>
                  <th>Occupancy</th>
                  <th class="text-right">Rent</th>
                  <th class="text-right">Paid</th>
                  <th>Status</th>
                  <th class="text-right">Balance</th>
                  <th class="text-right">Pay</th>
                </tr>
              </thead>
              <tbody>
                ${prop.rooms
                  .map(
                    (r) => `
                  <tr class="${r.monthOccupied ? '' : 'row-vacant'}">
                    <td>
                      <div class="room-cell-top">
                        <a href="/room.html?id=${encodeURIComponent(r.id)}&month=${encodeURIComponent(selectedMonth)}" class="fw-700">
                          ${App.escapeHtml(r.name)}
                        </a>
                        <span class="ref-code">${App.escapeHtml(r.referenceCode)}</span>
                      </div>
                      <div class="text-xs text-muted" style="margin-top:2px;">${App.escapeHtml(r.tenantName || 'No tenant')}</div>
                    </td>
                    <td>
                      <label class="occupancy-toggle-wrap">
                        <span class="toggle-switch">
                          <input type="checkbox" class="sheet-occ-toggle" data-room-id="${App.escapeHtml(r.id)}" ${r.monthOccupied ? 'checked' : ''} />
                          <span class="toggle-slider"></span>
                        </span>
                        <span class="occupancy-label ${r.monthOccupied ? 'is-occupied' : 'is-vacant'}">
                          ${r.monthOccupied ? 'Occupied' : 'Vacant'}
                        </span>
                      </label>
                    </td>
                    <td class="text-right ${r.monthOccupied ? 'fw-600' : 'text-muted'}" style="white-space:nowrap;">${App.formatZAR(r.monthRentDue)}</td>
                    <td class="text-right ${r.monthPaid > 0 ? 'fw-600 text-brand' : 'text-muted'}" style="white-space:nowrap;">${App.formatZAR(r.monthPaid)}</td>
                    <td>${App.statusBadge(r.monthStatus)}</td>
                    <td class="text-right fw-700 ${r.outstandingBalance > 0 ? 'text-danger' : 'text-brand'}" style="white-space:nowrap;">
                      ${r.outstandingBalance > 0 ? App.formatZAR(r.outstandingBalance) : r.creditBalance > 0 ? `+${App.formatZAR(r.creditBalance)}` : 'R 0.00'}
                    </td>
                    <td class="text-right" style="white-space:nowrap;">
                      <button class="btn btn-sm btn-soft btn-sheet-pay" data-room-id="${App.escapeHtml(r.id)}">+ Pay</button>
                    </td>
                  </tr>
                `
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>
      `
        )
        .join('');

      document.querySelectorAll('.sheet-occ-toggle').forEach((toggle) => {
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
            await loadMonthlySheet();
          } catch (err) {
            toggle.checked = !occupied;
            App.toast(err.message, 'error');
          } finally {
            toggle.disabled = false;
          }
        });
      });

      document.querySelectorAll('.btn-sheet-pay').forEach((btn) => {
        btn.addEventListener('click', () => {
          const r = monthlyRoomsIndex.get(btn.dataset.roomId);
          if (!r) return;
          document.getElementById('monthly-pay-title').textContent = `Record Payment — ${r.propertyName} · ${r.name}`;
          document.getElementById('mp-room-id').value = r.id;
          document.getElementById('mp-amount').value = r.outstandingBalance > 0 ? r.outstandingBalance : r.monthlyRent;
          document.getElementById('mp-date').value = new Date().toISOString().slice(0, 10);
          document.getElementById('mp-month').value = selectedMonth;
          document.getElementById('mp-method').value = 'cash';
          document.getElementById('mp-ref').value = r.referenceCode;
          document.getElementById('mp-notes').value = '';
          App.openModal('monthly-pay-modal');
        });
      });
    } catch (err) {
      App.toast(err.message, 'error');
    }
  }

  loadMonthlySheet();
})();
