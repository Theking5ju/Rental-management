/**
 * Shared client utilities: API requests, ZAR formatting, sidebar navigation,
 * month formatting, modals, and toast notifications.
 */

const App = (() => {
  async function api(url, options = {}) {
    const config = {
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
      ...options,
    };
    if (config.body && typeof config.body !== 'string') {
      config.body = JSON.stringify(config.body);
    }
    const res = await fetch(url, config);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
  }

  function formatZAR(amount) {
    const num = Number(amount || 0);
    return (
      'R ' +
      num.toLocaleString('en-ZA', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })
    );
  }

  function formatMonthLabel(ym) {
    if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return ym || '';
    const [y, m] = ym.split('-').map(Number);
    const date = new Date(y, m - 1, 1);
    return date.toLocaleDateString('en-ZA', { month: 'long', year: 'numeric' });
  }

  function formatDate(dateStr) {
    if (!dateStr) return '—';
    const d = new Date(dateStr.length === 10 ? `${dateStr}T00:00:00` : dateStr);
    if (Number.isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('en-ZA', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  function formatDateTime(dateStr) {
    if (!dateStr) return 'Never';
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return dateStr;
    return d.toLocaleString('en-ZA', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  function getCurrentMonth() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }

  function getQueryParam(name) {
    return new URLSearchParams(window.location.search).get(name);
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function statusBadge(status) {
    switch (status) {
      case 'paid':
        return '<span class="badge badge-paid">Paid</span>';
      case 'credit':
        return '<span class="badge badge-credit">Paid (Credit)</span>';
      case 'partial':
        return '<span class="badge badge-partial">Partial</span>';
      case 'vacant':
        return '<span class="badge badge-vacant">Vacant</span>';
      case 'vacant_paid':
        return '<span class="badge badge-vacant">Vacant · Paid</span>';
      default:
        return '<span class="badge badge-unpaid">Unpaid</span>';
    }
  }

  function sourceBadge(source, paymentMethod) {
    if (source === 'email') {
      return '<span class="badge badge-email">Email Sync</span>';
    }
    const labels = {
      cash: 'Manual · Cash',
      eft: 'Manual · Bank EFT',
      deposit: 'Manual · Bank Deposit',
      other: 'Manual · Other',
    };
    const label = labels[paymentMethod] || 'Manual';
    return `<span class="badge badge-manual">${label}</span>`;
  }

  function toast(message, type = 'success') {
    let container = document.getElementById('toast-container');
    if (!container) {
      container = document.createElement('div');
      container.id = 'toast-container';
      container.className = 'toast-container';
      document.body.appendChild(container);
    }
    const el = document.createElement('div');
    el.className = `toast ${type === 'error' ? 'toast-error' : type === 'info' ? 'toast-info' : ''}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s ease';
      setTimeout(() => el.remove(), 260);
    }, 3600);
  }

  function openModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.add('open');
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.remove('open');
  }

  function populateMonthSelect(selectEl, months, selectedMonth) {
    if (!selectEl) return;
    selectEl.innerHTML = months
      .map(
        (m) =>
          `<option value="${m}" ${m === selectedMonth ? 'selected' : ''}>${formatMonthLabel(m)}</option>`
      )
      .join('');
  }

  async function renderSidebar(activePage) {
    const mount = document.getElementById('sidebar-mount');
    if (!mount) return;

    const navItems = [
      {
        id: 'dashboard',
        href: '/index.html',
        label: 'Dashboard',
        icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/></svg>',
      },
      {
        id: 'properties',
        href: '/properties.html',
        label: 'Properties & Rooms',
        icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5"/><path d="M9 21v-6h6v6"/></svg>',
      },
      {
        id: 'monthly',
        href: '/monthly.html',
        label: 'Monthly Billing Sheet',
        icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>',
      },
      {
        id: 'payments',
        href: '/payments.html',
        label: 'Payments & Balances',
        icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>',
      },
      {
        id: 'email-sync',
        href: '/email-sync.html',
        label: 'Email Payment Sync',
        badgeId: 'nav-unmatched-badge',
        icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="4" width="20" height="16" rx="2"/><polyline points="22,6 12,13 2,6"/></svg>',
      },
      {
        id: 'settings',
        href: '/settings.html',
        label: 'Settings & Backup',
        icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
      },
    ];

    mount.innerHTML = `
      <div class="sidebar-overlay" id="sidebar-overlay"></div>
      <aside class="sidebar" id="sidebar">
        <a href="/index.html" class="sidebar-brand">
          <div class="brand-mark">Z</div>
          <div>
            <div class="brand-title" id="sidebar-owner-name">Zvarivadza Properties</div>
            <div class="brand-subtitle">Rental Management</div>
          </div>
        </a>
        <nav class="sidebar-nav">
          <div class="nav-section-label">Main Menu</div>
          ${navItems
            .map(
              (item) => `
            <a href="${item.href}" class="nav-link ${activePage === item.id ? 'active' : ''}">
              ${item.icon}
              <span>${item.label}</span>
              ${item.badgeId ? `<span class="nav-badge" id="${item.badgeId}" style="display:none;">0</span>` : ''}
            </a>
          `
            )
            .join('')}
          <div class="nav-section-label" style="margin-top:10px;">Quick Property Links</div>
          <div id="sidebar-property-links"></div>
        </nav>
        <div class="sidebar-footer">
          <div style="margin-bottom:6px;">Payment Email Inbox:</div>
          <a href="/email-sync.html" class="sidebar-email-pill" id="sidebar-email-pill">
            <span class="sidebar-email-dot"></span>
            <span id="sidebar-email-address">zvarivadzat@gmail.com</span>
          </a>
        </div>
      </aside>
    `;

    // Mobile drawer toggle
    const overlay = document.getElementById('sidebar-overlay');
    const sidebar = document.getElementById('sidebar');
    const menuBtn = document.getElementById('mobile-menu-btn');
    if (menuBtn && sidebar && overlay) {
      menuBtn.addEventListener('click', () => {
        sidebar.classList.toggle('open');
        overlay.classList.toggle('open');
      });
      overlay.addEventListener('click', () => {
        sidebar.classList.remove('open');
        overlay.classList.remove('open');
      });
    }

    // Close modals when clicking backdrop
    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) backdrop.classList.remove('open');
      });
    });

    // Hydrate quick property links + unmatched email count + owner name
    try {
      const dash = await api('/api/dashboard');
      const ownerEl = document.getElementById('sidebar-owner-name');
      if (ownerEl && dash.settings?.ownerName) ownerEl.textContent = dash.settings.ownerName;

      const emailEl = document.getElementById('sidebar-email-address');
      if (emailEl && dash.emailStatus?.address) emailEl.textContent = dash.emailStatus.address;

      const badge = document.getElementById('nav-unmatched-badge');
      if (badge && dash.totals?.unmatchedEmailsCount > 0) {
        badge.textContent = dash.totals.unmatchedEmailsCount;
        badge.style.display = 'inline-block';
      }

      const propLinks = document.getElementById('sidebar-property-links');
      if (propLinks && Array.isArray(dash.properties)) {
        const currentPropId = getQueryParam('id');
        propLinks.innerHTML = dash.properties
          .map(
            (p) => `
          <a href="/property.html?id=${encodeURIComponent(p.id)}" class="nav-link ${
              activePage === 'property' && currentPropId === p.id ? 'active' : ''
            }">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 21h18"/><path d="M5 21V7l7-4 7 4v14"/></svg>
            <span>${escapeHtml(p.name)}</span>
            <span class="nav-count">${p.occupiedRooms}/${p.totalRooms}</span>
          </a>
        `
          )
          .join('');
      }
    } catch (_) {
      // ignore sidebar hydration failure
    }
  }

  return {
    api,
    formatZAR,
    formatMonthLabel,
    formatDate,
    formatDateTime,
    getCurrentMonth,
    getQueryParam,
    escapeHtml,
    statusBadge,
    sourceBadge,
    toast,
    openModal,
    closeModal,
    populateMonthSelect,
    renderSidebar,
  };
})();
