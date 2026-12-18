(async function () {
  let allRooms = [];
  let emailLogs = [];

  await App.renderSidebar('email-sync');

  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => App.closeModal(btn.dataset.closeModal));
  });

  document.getElementById('em-date').value = new Date().toISOString().slice(0, 10);

  // Sync Gmail Inbox button
  document.getElementById('btn-sync-now').addEventListener('click', async () => {
    const btn = document.getElementById('btn-sync-now');
    btn.disabled = true;
    btn.textContent = 'Syncing Gmail...';
    try {
      const res = await App.api('/api/email/sync', { method: 'POST' });
      App.toast(res.lastSyncStatus || 'Gmail inbox synced!');
      await loadEmailPage();
      await App.renderSidebar('email-sync');
    } catch (err) {
      App.toast(err.message, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Sync Gmail Inbox Now';
    }
  });

  // Fill realistic South African bank notification sample for any chosen room
  document.getElementById('btn-fill-sample').addEventListener('click', () => {
    const roomId = document.getElementById('sim-preset-room').value;
    const r = allRooms.find((x) => x.id === roomId) || allRooms[0];
    if (!r) return;

    const amount = r.outstandingBalance > 0 ? r.outstandingBalance : r.monthlyRent;
    const formattedAmt = Number(amount).toLocaleString('en-ZA', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    const templates = [
      {
        from: 'FNB Payment Notification <inContact@fnb.co.za>',
        subject: `FNB :-) R${formattedAmt} paid to cheque a/c..4821 Ref: ${r.referenceCode}`,
        body: `FNB :-) R${formattedAmt} paid to cheque a/c..4821 @ EFT Credit.\nBeneficiary Reference: ${r.referenceCode}\nFrom: ${r.tenantName || 'Tenant'}\nAvail bal R48,350.00.`,
      },
      {
        from: 'Capitec Bank <notifications@capitecbank.co.za>',
        subject: `Capitec: Payment Received R ${formattedAmt} (${r.referenceCode})`,
        body: `Dear Client,\nA payment of R ${formattedAmt} has been deposited into your account.\nMy Reference: ${r.referenceCode}\nSender: ${r.tenantName || 'Tenant'}\nAvailable Balance: R 51,200.00`,
      },
      {
        from: 'Standard Bank <alerts@standardbank.co.za>',
        subject: `Standard Bank Payment Alert: R${formattedAmt} Credit`,
        body: `Payment Received into your cheque account.\nAmount: R ${formattedAmt}\nPayment Reference: ${r.referenceCode}\nDate: ${new Date().toISOString().slice(0, 10)}\nCurrent Balance: R 39,900.00`,
      },
    ];

    const pick = templates[Math.floor(Math.random() * templates.length)];
    document.getElementById('em-from').value = pick.from;
    document.getElementById('em-subject').value = pick.subject;
    document.getElementById('em-body').value = pick.body;
    document.getElementById('preview-result-box').style.display = 'none';
    App.toast(`Loaded sample bank payment email for ${r.propertyName} · ${r.name} (${r.referenceCode})`, 'info');
  });

  // Preview parser detection before saving
  document.getElementById('btn-preview-parse').addEventListener('click', async () => {
    const box = document.getElementById('preview-result-box');
    try {
      const res = await App.api('/api/email/ingest', {
        method: 'POST',
        body: {
          from: document.getElementById('em-from').value,
          subject: document.getElementById('em-subject').value,
          body: document.getElementById('em-body').value,
          date: document.getElementById('em-date').value,
          previewOnly: true,
        },
      });
      const p = res.preview;
      box.style.display = 'flex';
      if (p.matchedRoom && p.detectedAmount) {
        box.className = 'banner banner-success';
        box.innerHTML = `<div><strong>Ready to Auto-Match!</strong> Detected <strong>${App.formatZAR(p.detectedAmount)}</strong> with reference <span class="ref-code">${App.escapeHtml(p.detectedReference)}</span> → <strong>${App.escapeHtml(p.matchedPropertyName)} · ${App.escapeHtml(p.matchedRoom.name)}</strong>.</div>`;
      } else if (p.detectedAmount) {
        box.className = 'banner banner-warning';
        box.innerHTML = `<div><strong>Amount detected (${App.formatZAR(p.detectedAmount)})</strong>, but reference "${App.escapeHtml(p.detectedReference || 'none')}" did not match any room. It will be placed in the Unmatched Queue for 1-click assignment.</div>`;
      } else {
        box.className = 'banner banner-warning';
        box.innerHTML = `<div><strong>No ZAR payment amount detected.</strong> Make sure the email includes an amount like <code>R 2,500.00</code> or <code>ZAR 2500</code>.</div>`;
      }
    } catch (err) {
      App.toast(err.message, 'error');
    }
  });

  // Submit pasted / simulated email
  document.getElementById('ingest-email-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const res = await App.api('/api/email/ingest', {
        method: 'POST',
        body: {
          from: document.getElementById('em-from').value,
          subject: document.getElementById('em-subject').value,
          body: document.getElementById('em-body').value,
          date: document.getElementById('em-date').value,
        },
      });
      if (res.result.matchedPayments > 0) {
        App.toast('Payment auto-matched from email reference and balance updated!');
      } else if (res.result.unmatchedQueued > 0) {
        App.toast('Email queued under Unmatched Emails — assign it to a room below.', 'info');
      } else {
        App.toast('Email logged (no payment amount found).', 'info');
      }
      document.getElementById('em-subject').value = '';
      document.getElementById('em-body').value = '';
      document.getElementById('preview-result-box').style.display = 'none';
      await loadEmailPage();
      await App.renderSidebar('email-sync');
    } catch (err) {
      App.toast(err.message, 'error');
    }
  });

  // Assign unmatched email submit
  document.getElementById('assign-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const logId = document.getElementById('assign-log-id').value;
    try {
      await App.api(`/api/email/logs/${encodeURIComponent(logId)}/assign`, {
        method: 'POST',
        body: {
          roomId: document.getElementById('assign-room').value,
          amount: Number(document.getElementById('assign-amount').value),
          billingMonth: document.getElementById('assign-month').value,
          saveAsAlias: document.getElementById('assign-save-alias').checked,
        },
      });
      App.closeModal('assign-modal');
      App.toast('Email assigned to room and payment recorded!');
      await loadEmailPage();
      await App.renderSidebar('email-sync');
    } catch (err) {
      App.toast(err.message, 'error');
    }
  });

  async function loadEmailPage() {
    try {
      const [roomsRes, emailRes] = await Promise.all([
        App.api('/api/rooms'),
        App.api('/api/email/logs'),
      ]);

      allRooms = roomsRes.rooms;
      emailLogs = emailRes.logs;
      const cfg = emailRes.emailConfig;

      // Populate room dropdowns
      const roomOptions = allRooms
        .map(
          (r) =>
            `<option value="${App.escapeHtml(r.id)}">${App.escapeHtml(r.propertyName)} — ${App.escapeHtml(r.name)} (${App.escapeHtml(r.referenceCode)})${
              r.outstandingBalance > 0 ? ` · Owes ${App.formatZAR(r.outstandingBalance)}` : ''
            }</option>`
        )
        .join('');
      document.getElementById('sim-preset-room').innerHTML = roomOptions;
      document.getElementById('assign-room').innerHTML = roomOptions;

      // Banner & stats
      document.getElementById('email-sync-subtitle').textContent =
        `Automatically detects rent payments sent to ${cfg.address} using room references`;
      document.getElementById('estat-address').textContent = cfg.address;
      document.getElementById('estat-last-sync').textContent = `Last sync: ${App.formatDateTime(cfg.lastSyncAt)}`;
      document.getElementById('estat-matched').textContent = emailRes.counts.matched;
      document.getElementById('estat-unmatched').textContent = emailRes.counts.unmatched;
      document.getElementById('estat-total').textContent = emailRes.counts.total;

      const banner = document.getElementById('gmail-status-banner');
      document.getElementById('gmail-banner-title').textContent = cfg.hasAppPassword
        ? `Live Gmail Connected: ${cfg.address}`
        : `Gmail Ready to Connect: ${cfg.address}`;
      document.getElementById('gmail-banner-desc').textContent = cfg.hasAppPassword
        ? `${cfg.lastSyncStatus || 'Ready to sync'}${cfg.autoSyncEnabled ? ` · Auto-sync every ${cfg.autoSyncIntervalMinutes} min` : ''}`
        : 'Add a 16-character Gmail App Password in Settings to pull live bank emails from zvarivadzat@gmail.com, or test right now using the simulator below.';
      banner.className = cfg.hasAppPassword ? 'banner banner-success' : 'banner banner-info';

      // Unmatched emails table
      const unmatched = emailLogs.filter((l) => l.status === 'unmatched');
      const unmatchedCard = document.getElementById('unmatched-card');
      if (unmatched.length === 0) {
        unmatchedCard.style.display = 'none';
      } else {
        unmatchedCard.style.display = 'block';
        document.getElementById('unmatched-tbody').innerHTML = unmatched
          .map(
            (l) => `
          <tr>
            <td class="text-sm">${App.formatDate(l.date)}</td>
            <td>
              <div class="fw-600">${App.escapeHtml(l.subject)}</div>
              <div class="text-xs text-muted">${App.escapeHtml(l.from)}</div>
              <div class="text-xs text-muted" style="margin-top:2px;">${App.escapeHtml(l.snippet)}</div>
            </td>
            <td><span class="ref-code">${App.escapeHtml(l.detectedReference || 'None')}</span></td>
            <td class="text-right fw-700">${App.formatZAR(l.detectedAmount)}</td>
            <td class="text-right">
              <div style="display:inline-flex;gap:6px;">
                <button class="btn btn-sm btn-primary btn-assign-email" data-id="${App.escapeHtml(l.id)}">Assign to Room</button>
                <button class="btn btn-sm btn-secondary btn-ignore-email" data-id="${App.escapeHtml(l.id)}">Ignore</button>
              </div>
            </td>
          </tr>
        `
          )
          .join('');

        document.querySelectorAll('.btn-assign-email').forEach((btn) => {
          btn.addEventListener('click', () => {
            const log = emailLogs.find((x) => x.id === btn.dataset.id);
            if (!log) return;
            document.getElementById('assign-log-id').value = log.id;
            document.getElementById('assign-email-preview').textContent =
              `From: ${log.from}\nSubject: ${log.subject}\nDetected Reference: ${log.detectedReference || 'None'}\n\n${log.snippet}`;
            document.getElementById('assign-amount').value = log.detectedAmount || '';
            document.getElementById('assign-month').value = (log.date || new Date().toISOString()).slice(0, 7);
            App.openModal('assign-modal');
          });
        });

        document.querySelectorAll('.btn-ignore-email').forEach((btn) => {
          btn.addEventListener('click', async () => {
            try {
              await App.api(`/api/email/logs/${encodeURIComponent(btn.dataset.id)}/ignore`, { method: 'PATCH' });
              App.toast('Email marked as ignored.');
              await loadEmailPage();
              await App.renderSidebar('email-sync');
            } catch (err) {
              App.toast(err.message, 'error');
            }
          });
        });
      }

      // Full email logs table
      const logsTbody = document.getElementById('email-logs-tbody');
      if (emailLogs.length === 0) {
        logsTbody.innerHTML = `<tr><td colspan="5" class="empty-state">No payment emails processed yet.</td></tr>`;
      } else {
        logsTbody.innerHTML = emailLogs
          .map((l) => {
            let statusHtml = '<span class="badge badge-vacant">Ignored</span>';
            if (l.status === 'matched') {
              statusHtml = `
                <span class="badge badge-paid">Matched</span>
                <div class="text-xs" style="margin-top:4px;">
                  <a href="/room.html?id=${encodeURIComponent(l.matchedRoomId)}" style="color:var(--brand);font-weight:600;">
                    ${App.escapeHtml(l.propertyName || '')} · ${App.escapeHtml(l.roomName || '')}
                  </a>
                </div>`;
            } else if (l.status === 'unmatched') {
              statusHtml = '<span class="badge badge-partial">Needs Review</span>';
            }

            return `
              <tr>
                <td class="text-sm">${App.formatDate(l.date)}</td>
                <td>
                  <div class="fw-600">${App.escapeHtml(l.subject)}</div>
                  <div class="text-xs text-muted">${App.escapeHtml(l.from)}</div>
                </td>
                <td><span class="ref-code">${App.escapeHtml(l.detectedReference || '—')}</span></td>
                <td class="text-right fw-700 ${l.detectedAmount ? 'text-brand' : 'text-muted'}">
                  ${l.detectedAmount ? App.formatZAR(l.detectedAmount) : '—'}
                </td>
                <td>${statusHtml}</td>
              </tr>
            `;
          })
          .join('');
      }
    } catch (err) {
      App.toast(err.message, 'error');
    }
  }

  loadEmailPage();
})();
