(async function () {
  let selectedMonth = App.getQueryParam('month') || App.getCurrentMonth();

  await App.renderSidebar('dashboard');

  const monthSelect = document.getElementById('month-selector');
  monthSelect.addEventListener('change', () => {
    selectedMonth = monthSelect.value;
    loadDashboard();
  });

  async function loadDashboard() {
    try {
      const data = await App.api(`/api/dashboard?month=${encodeURIComponent(selectedMonth)}`);
      App.populateMonthSelect(monthSelect, data.availableMonths, data.totals.selectedMonth);

      document.getElementById('dashboard-subtitle').textContent =
        `Showing ${App.formatMonthLabel(data.totals.selectedMonth)} · Email inbox: ${data.emailStatus.address}`;

      // Unmatched emails alert
      const banner = document.getElementById('unmatched-banner');
      if (data.totals.unmatchedEmailsCount > 0) {
        banner.style.display = 'flex';
        document.getElementById('unmatched-banner-text').textContent =
          `${data.totals.unmatchedEmailsCount} payment email(s) sent to ${data.emailStatus.address} could not be auto-matched to a room reference.`;
      } else {
        banner.style.display = 'none';
      }

      // KPI stats
      document.getElementById('stat-collected').textContent = App.formatZAR(data.totals.monthCollected);
      document.getElementById('stat-collected-meta').textContent =
        `${data.totals.collectionRate}% of ${App.formatMonthLabel(data.totals.selectedMonth)} billed rent`;

      document.getElementById('stat-expected').textContent = App.formatZAR(data.totals.monthExpected);
      document.getElementById('stat-expected-meta').textContent =
        `${data.totals.occupiedRooms} occupied unit(s) billed · ${data.totals.vacantRooms} vacant (R 0.00)`;

      document.getElementById('stat-outstanding').textContent = App.formatZAR(data.totals.totalOutstanding);
      document.getElementById('stat-outstanding-meta').textContent =
        `${data.overdueRooms.length} room(s) currently have a balance due`;

      document.getElementById('stat-occupancy').textContent =
        `${data.totals.occupiedRooms} / ${data.totals.totalRooms}`;
      document.getElementById('stat-occupancy-meta').textContent =
        `${data.totals.occupancyRate}% occupied · ${data.totals.vacantRooms} vacant`;

      // Property cards
      const grid = document.getElementById('properties-grid');
      if (data.properties.length === 0) {
        grid.innerHTML = `<div class="empty-state">No properties added yet. <a href="/properties.html" style="color:var(--brand);font-weight:600;">Add a property</a></div>`;
      } else {
        grid.innerHTML = data.properties
          .map((p) => {
            const typeLabel = p.type === 'apartment' ? 'Apartment' : 'House';
            const iconSvg =
              p.type === 'apartment'
                ? '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="2" width="16" height="20" rx="2"/><line x1="9" y1="6" x2="9" y2="6.01"/><line x1="15" y1="6" x2="15" y2="6.01"/><line x1="9" y1="10" x2="9" y2="10.01"/><line x1="15" y1="10" x2="15" y2="10.01"/><line x1="9" y1="14" x2="9" y2="14.01"/><line x1="15" y1="14" x2="15" y2="14.01"/><path d="M9 22v-4h6v4"/></svg>'
                : '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5"/><path d="M9 21v-6h6v6"/></svg>';

            return `
              <a href="/property.html?id=${encodeURIComponent(p.id)}&month=${encodeURIComponent(selectedMonth)}" class="property-card">
                <div class="property-card-top">
                  <div style="display:flex;gap:12px;align-items:center;">
                    <div class="property-icon ${p.type}">${iconSvg}</div>
                    <div>
                      <div style="font-size:17px;font-weight:700;">${App.escapeHtml(p.name)}</div>
                      <div class="text-xs text-muted">${typeLabel} · ${p.totalRooms} ${p.totalRooms === 1 ? 'Unit' : 'Rooms'}</div>
                    </div>
                  </div>
                  <span class="badge ${p.vacantRooms > 0 ? 'badge-vacant' : 'badge-paid'}">
                    ${p.occupiedRooms}/${p.totalRooms} Occupied
                  </span>
                </div>

                <div class="property-metrics">
                  <div>
                    <div class="metric-item-label">Collected (${selectedMonth})</div>
                    <div class="metric-item-val text-brand">${App.formatZAR(p.monthCollected)}</div>
                  </div>
                  <div>
                    <div class="metric-item-label">Expected Rent</div>
                    <div class="metric-item-val">${App.formatZAR(p.monthExpected)}</div>
                  </div>
                  <div>
                    <div class="metric-item-label">Total Outstanding</div>
                    <div class="metric-item-val ${p.totalOutstanding > 0 ? 'text-danger' : ''}">${App.formatZAR(p.totalOutstanding)}</div>
                  </div>
                  <div>
                    <div class="metric-item-label">Vacant Rooms</div>
                    <div class="metric-item-val">${p.vacantRooms}</div>
                  </div>
                </div>

                <div>
                  <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:5px;">
                    <span class="text-muted">Monthly collection</span>
                    <span class="fw-600">${p.collectionRate}%</span>
                  </div>
                  <div class="progress-bar-track">
                    <div class="progress-bar-fill" style="width:${p.collectionRate}%"></div>
                  </div>
                </div>

                <div style="display:flex;justify-content:space-between;align-items:center;padding-top:4px;font-size:13px;font-weight:600;color:var(--brand);">
                  <span>Open ${App.escapeHtml(p.name)} Rooms</span>
                  <span>→</span>
                </div>
              </a>
            `;
          })
          .join('');
      }

      // Overdue table
      const overdueTbody = document.getElementById('overdue-tbody');
      if (data.overdueRooms.length === 0) {
        overdueTbody.innerHTML = `<tr><td colspan="4" class="empty-state">All occupied rooms are fully paid!</td></tr>`;
      } else {
        overdueTbody.innerHTML = data.overdueRooms
          .slice(0, 8)
          .map(
            (r) => `
          <tr>
            <td>
              <a href="/room.html?id=${encodeURIComponent(r.id)}" style="font-weight:600;color:var(--text-primary);">
                ${App.escapeHtml(r.propertyName)} · ${App.escapeHtml(r.name)}
              </a>
              <div class="text-xs text-muted">${App.escapeHtml(r.tenantName || 'No tenant name')}</div>
            </td>
            <td><span class="ref-code">${App.escapeHtml(r.referenceCode)}</span></td>
            <td>${App.statusBadge(r.monthStatus)}</td>
            <td class="text-right fw-700 text-danger">${App.formatZAR(r.outstandingBalance)}</td>
          </tr>
        `
          )
          .join('');
      }

      // Recent payments table
      const payTbody = document.getElementById('recent-payments-tbody');
      if (data.recentPayments.length === 0) {
        payTbody.innerHTML = `<tr><td colspan="4" class="empty-state">No payments recorded yet.</td></tr>`;
      } else {
        payTbody.innerHTML = data.recentPayments
          .slice(0, 8)
          .map(
            (p) => `
          <tr>
            <td class="text-sm">${App.formatDate(p.date)}</td>
            <td>
              <a href="/room.html?id=${encodeURIComponent(p.roomId)}" class="fw-600">
                ${App.escapeHtml(p.propertyName)} · ${App.escapeHtml(p.roomName)}
              </a>
              <div class="text-xs text-muted">Ref: ${App.escapeHtml(p.reference)}</div>
            </td>
            <td>${App.sourceBadge(p.source, p.paymentMethod)}</td>
            <td class="text-right fw-700 text-brand">${App.formatZAR(p.amount)}</td>
          </tr>
        `
          )
          .join('');
      }
    } catch (err) {
      App.toast(err.message, 'error');
    }
  }

  loadDashboard();
})();
