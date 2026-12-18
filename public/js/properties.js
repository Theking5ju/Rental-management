(async function () {
  let selectedMonth = App.getQueryParam('month') || App.getCurrentMonth();
  let propertiesCache = [];

  await App.renderSidebar('properties');

  const monthSelect = document.getElementById('month-selector');
  monthSelect.addEventListener('change', () => {
    selectedMonth = monthSelect.value;
    loadProperties();
  });

  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => App.closeModal(btn.dataset.closeModal));
  });

  const propTypeEl = document.getElementById('prop-type');
  propTypeEl.addEventListener('change', () => {
    if (!document.getElementById('prop-id').value) {
      document.getElementById('prop-rooms-count').value = propTypeEl.value === 'apartment' ? 1 : 7;
      document.getElementById('prop-default-rent').value = propTypeEl.value === 'apartment' ? 6500 : 2500;
    }
  });

  document.getElementById('btn-open-add-property').addEventListener('click', () => {
    document.getElementById('property-modal-title').textContent = 'Add New Property';
    document.getElementById('prop-id').value = '';
    document.getElementById('prop-name').value = '';
    document.getElementById('prop-type').value = 'house';
    document.getElementById('prop-address').value = '';
    document.getElementById('prop-description').value = '';
    document.getElementById('prop-rooms-count').value = 7;
    document.getElementById('prop-default-rent').value = 2500;
    document.getElementById('initial-rooms-wrap').style.display = 'flex';
    document.getElementById('default-rent-wrap').style.display = 'flex';
    App.openModal('property-modal');
  });

  document.getElementById('property-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('prop-id').value;
    const payload = {
      name: document.getElementById('prop-name').value,
      type: document.getElementById('prop-type').value,
      address: document.getElementById('prop-address').value,
      description: document.getElementById('prop-description').value,
    };

    try {
      if (id) {
        await App.api(`/api/properties/${encodeURIComponent(id)}`, {
          method: 'PUT',
          body: payload,
        });
        App.toast('Property updated successfully.');
      } else {
        payload.initialRoomCount = Number(document.getElementById('prop-rooms-count').value || 7);
        payload.defaultRent = Number(document.getElementById('prop-default-rent').value || 2500);
        await App.api('/api/properties', {
          method: 'POST',
          body: payload,
        });
        App.toast('New property created!');
      }
      App.closeModal('property-modal');
      await loadProperties();
      await App.renderSidebar('properties');
    } catch (err) {
      App.toast(err.message, 'error');
    }
  });

  async function loadProperties() {
    try {
      const data = await App.api(`/api/properties?month=${encodeURIComponent(selectedMonth)}`);
      App.populateMonthSelect(monthSelect, data.availableMonths, data.selectedMonth);
      propertiesCache = data.properties;

      const list = document.getElementById('properties-list');
      if (data.properties.length === 0) {
        list.innerHTML = `<div class="empty-state">No properties found. Click "+ Add Property" to get started.</div>`;
        return;
      }

      list.innerHTML = data.properties
        .map((p) => {
          const typeLabel = p.type === 'apartment' ? 'Apartment' : 'Rental House';
          const iconSvg =
            p.type === 'apartment'
              ? '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="2" width="16" height="20" rx="2"/><path d="M9 22v-4h6v4"/></svg>'
              : '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5"/><path d="M9 21v-6h6v6"/></svg>';

          return `
            <div class="property-card">
              <div class="property-card-top">
                <div style="display:flex;gap:12px;align-items:center;">
                  <div class="property-icon ${p.type}">${iconSvg}</div>
                  <div>
                    <div style="font-size:18px;font-weight:700;">${App.escapeHtml(p.name)}</div>
                    <div class="text-xs text-muted">${typeLabel} · ${App.escapeHtml(p.address || 'No address set')}</div>
                  </div>
                </div>
                <span class="badge ${p.vacantRooms > 0 ? 'badge-vacant' : 'badge-paid'}">
                  ${p.occupiedRooms}/${p.totalRooms} Occupied
                </span>
              </div>

              ${p.description ? `<div class="text-sm text-muted">${App.escapeHtml(p.description)}</div>` : ''}

              <div class="property-metrics">
                <div>
                  <div class="metric-item-label">Total Rooms/Units</div>
                  <div class="metric-item-val">${p.totalRooms} (${p.vacantRooms} Vacant)</div>
                </div>
                <div>
                  <div class="metric-item-label">Billed (${selectedMonth})</div>
                  <div class="metric-item-val">${App.formatZAR(p.monthExpected)}</div>
                </div>
                <div>
                  <div class="metric-item-label">Collected (${selectedMonth})</div>
                  <div class="metric-item-val text-brand">${App.formatZAR(p.monthCollected)}</div>
                </div>
                <div>
                  <div class="metric-item-label">Total Outstanding</div>
                  <div class="metric-item-val ${p.totalOutstanding > 0 ? 'text-danger' : ''}">${App.formatZAR(p.totalOutstanding)}</div>
                </div>
              </div>

              <div style="display:flex;gap:8px;margin-top:auto;">
                <a href="/property.html?id=${encodeURIComponent(p.id)}&month=${encodeURIComponent(selectedMonth)}" class="btn btn-primary" style="flex:1;">
                  Open Rooms →
                </a>
                <button class="btn btn-secondary btn-edit-prop" data-id="${App.escapeHtml(p.id)}">Edit</button>
              </div>
            </div>
          `;
        })
        .join('');

      document.querySelectorAll('.btn-edit-prop').forEach((btn) => {
        btn.addEventListener('click', () => {
          const prop = propertiesCache.find((x) => x.id === btn.dataset.id);
          if (!prop) return;
          document.getElementById('property-modal-title').textContent = `Edit ${prop.name}`;
          document.getElementById('prop-id').value = prop.id;
          document.getElementById('prop-name').value = prop.name;
          document.getElementById('prop-type').value = prop.type;
          document.getElementById('prop-address').value = prop.address || '';
          document.getElementById('prop-description').value = prop.description || '';
          document.getElementById('initial-rooms-wrap').style.display = 'none';
          document.getElementById('default-rent-wrap').style.display = 'none';
          App.openModal('property-modal');
        });
      });
    } catch (err) {
      App.toast(err.message, 'error');
    }
  }

  loadProperties();
})();
