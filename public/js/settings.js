(async function () {
  await App.renderSidebar('settings');

  async function loadSettings() {
    try {
      const { settings } = await App.api('/api/settings');
      document.getElementById('set-owner').value = settings.ownerName || '';
      document.getElementById('set-email').value = settings.email.address || 'zvarivadzat@gmail.com';
      document.getElementById('set-app-password').value = settings.email.hasAppPassword ? '••••••••••••••••' : '';
      document.getElementById('app-pass-hint').textContent = settings.email.hasAppPassword
        ? 'A Gmail App Password is saved locally. Leave masked to keep it, or paste a new one.'
        : 'Not set yet. Follow the 2-minute guide on the right to generate a Gmail App Password.';
      document.getElementById('set-lookback').value = settings.email.lookbackDays || 45;
      document.getElementById('set-due-day').value = settings.dueDayOfMonth || 5;
      document.getElementById('set-autosync').value = String(Boolean(settings.email.autoSyncEnabled));
      document.getElementById('set-interval').value = settings.email.autoSyncIntervalMinutes || 15;
    } catch (err) {
      App.toast(err.message, 'error');
    }
  }

  document.getElementById('settings-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await App.api('/api/settings', {
        method: 'PUT',
        body: {
          ownerName: document.getElementById('set-owner').value,
          dueDayOfMonth: Number(document.getElementById('set-due-day').value || 5),
          email: {
            address: document.getElementById('set-email').value,
            appPassword: document.getElementById('set-app-password').value,
            lookbackDays: Number(document.getElementById('set-lookback').value || 45),
            autoSyncEnabled: document.getElementById('set-autosync').value === 'true',
            autoSyncIntervalMinutes: Number(document.getElementById('set-interval').value || 15),
          },
        },
      });
      App.toast('Settings saved successfully!');
      await loadSettings();
      await App.renderSidebar('settings');
    } catch (err) {
      App.toast(err.message, 'error');
    }
  });

  document.getElementById('btn-test-imap').addEventListener('click', async () => {
    const btn = document.getElementById('btn-test-imap');
    btn.disabled = true;
    btn.textContent = 'Testing Connection...';
    try {
      const res = await App.api('/api/email/test', {
        method: 'POST',
        body: {
          address: document.getElementById('set-email').value,
          appPassword: document.getElementById('set-app-password').value,
        },
      });
      App.toast(res.message);
    } catch (err) {
      App.toast(err.message, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Test Gmail Connection';
    }
  });

  document.getElementById('btn-clear-pass').addEventListener('click', async () => {
    if (!confirm('Remove the saved Gmail App Password?')) return;
    try {
      await App.api('/api/settings', {
        method: 'PUT',
        body: { email: { clearAppPassword: true } },
      });
      App.toast('Saved Gmail App Password cleared.');
      await loadSettings();
    } catch (err) {
      App.toast(err.message, 'error');
    }
  });

  document.getElementById('restore-file-input').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      if (!confirm('Restore data from this backup file? Your current data will be backed up automatically first.')) {
        e.target.value = '';
        return;
      }
      await App.api('/api/backup/import', { method: 'POST', body: json });
      App.toast('Backup restored successfully!');
      await loadSettings();
      await App.renderSidebar('settings');
    } catch (err) {
      App.toast(`Restore failed: ${err.message}`, 'error');
    } finally {
      e.target.value = '';
    }
  });

  document.getElementById('btn-reset-sample').addEventListener('click', async () => {
    if (!confirm('Reset database to the starter sample data (House 1, House 2, Apartment 1)? A backup will be saved first.')) return;
    try {
      await App.api('/api/backup/reset-sample', { method: 'POST' });
      App.toast('Sample data restored.');
      await loadSettings();
      await App.renderSidebar('settings');
    } catch (err) {
      App.toast(err.message, 'error');
    }
  });

  loadSettings();
})();
