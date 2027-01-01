import { useState, useEffect, useMemo, useRef } from 'react';
import {
  Bell, Menu, X, MessageSquare, Rss,
  LogOut, Settings, Download, ChevronRight, ArrowLeft, WifiOff, RotateCcw,
  PanelLeftClose, PanelLeftOpen,
} from 'lucide-react';
import { collection, query, where, onSnapshot, orderBy, limit } from 'firebase/firestore';
import { db } from '../firebase';
import { useUser } from '../context/UserContext';
import { useDemo } from '../context/DemoContext.tsx';
import { useI18n } from '../i18n/I18nContext.tsx';
import { PORTAL_ROLES, normalizePortalRole } from '../types/contracts.ts';
import {
  DEFAULT_QUIET_HOURS,
  resolveNotificationTarget,
  shouldDeliverForegroundBanner,
} from '../domain/notifications.ts';
import BrandMark from './common/BrandMark.tsx';
import LanguageSwitcher from './common/LanguageSwitcher.tsx';
import ForegroundAlertBanner from './common/ForegroundAlertBanner.tsx';
import UpdatePrompt from './common/UpdatePrompt.tsx';
import NotificationsPanel from './NotificationsPanel';
import ChatBox from './ChatBox';
import CommunityFeed from './CommunityFeed';
import DownloadPage from './DownloadPage';
import AppFooter from './AppFooter';
import ThemeToggle from './ThemeToggle';

const LIST_VIEW_TABS = new Set(['jobs', 'saved', 'applications', 'workforce', 'hiring', 'bookings']);

export default function DashboardShell({
  role,
  tabs,
  activeTab,
  setActiveTab,
  children,
  extraMenuLinks = [],
}) {
  const { user, profile, signOut, switchRole } = useUser();
  const { active: demoActive, demoRole, setDemoRole, resetDemo, exitDemo, demoBooking } = useDemo();
  const { t } = useI18n();

  const [showNotifs, setShowNotifs] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [shellTab, setShellTab] = useState(null); // chat | feed | download
  const [unreadCount, setUnreadCount] = useState(0);
  const [foregroundBanner, setForegroundBanner] = useState(null);
  const [isOnline, setIsOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try { return localStorage.getItem('tc-sidebar-collapsed') === 'true'; } catch { return false; }
  });

  const scrollAreaRef = useRef(null);
  const scrollPositionsRef = useRef({});
  const prevRouteKeyRef = useRef(`${shellTab || activeTab}`);

  const routeKey = shellTab || activeTab;

  // Scroll reset on new page, restore when returning to list views
  useEffect(() => {
    const el = scrollAreaRef.current;
    const prevKey = prevRouteKeyRef.current;
    if (el && prevKey !== routeKey) {
      if (LIST_VIEW_TABS.has(routeKey) && scrollPositionsRef.current[routeKey] != null) {
        window.requestAnimationFrame(() => {
          el.scrollTop = scrollPositionsRef.current[routeKey];
        });
      } else {
        el.scrollTop = 0;
      }
      prevRouteKeyRef.current = routeKey;
    }
  }, [routeKey]);

  const handleScroll = (e) => {
    if (LIST_VIEW_TABS.has(routeKey)) {
      scrollPositionsRef.current[routeKey] = e.currentTarget.scrollTop;
    }
  };

  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try { localStorage.setItem('tc-sidebar-collapsed', String(next)); } catch { /* ignore */ }
      return next;
    });
  };

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Up to 5 persistent mobile destinations per portal (floating Liquid Glass capsule)
  const bottomTabs = useMemo(() => tabs.slice(0, 5), [tabs]);

  const approvedRoles = useMemo(() => {
    if (demoActive) return PORTAL_ROLES.map((r) => r.id);
    if (Array.isArray(profile?.approvedRoles) && profile.approvedRoles.length > 0) {
      return profile.approvedRoles.map(normalizePortalRole).filter(Boolean);
    }
    return [];
  }, [demoActive, profile]);

  const isJobFinder = demoActive ? demoRole === 'jobfinder' : profile?.role === 'jobfinder';
  const name = demoActive
    ? `${PORTAL_ROLES.find((p) => p.id === demoRole)?.displayName || 'Demo'} User`
    : profile?.fullName || profile?.email?.split('@')[0] || 'User';

  useEffect(() => {
    if (demoActive || !user) return undefined;
    const q = query(collection(db, 'notifications'), where('userId', '==', user.uid), where('read', '==', false));
    return onSnapshot(q, (s) => setUnreadCount(s.size), () => setUnreadCount(0));
  }, [user, demoActive]);

  // Foreground Liquid Glass notification banner listener (respects quiet hours!)
  useEffect(() => {
    if (demoActive || !user) return undefined;
    let initialLoad = true;
    const q = query(
      collection(db, 'notifications'),
      where('userId', '==', user.uid),
      orderBy('timestamp', 'desc'),
      limit(1),
    );
    return onSnapshot(
      q,
      (snap) => {
        if (initialLoad) {
          initialLoad = false;
          return;
        }
        if (snap.empty) return;
        const d = snap.docs[0];
        const raw = d.data();
        const item = {
          id: d.id,
          ...raw,
          timestampMs: raw.timestamp?.toMillis ? raw.timestamp.toMillis() : Date.now(),
        };
        if (shouldDeliverForegroundBanner(item, DEFAULT_QUIET_HOURS)) {
          setForegroundBanner(item);
        }
      },
      () => {},
    );
  }, [user, demoActive]);

  const handleOpenNotification = (item) => {
    setShowNotifs(false);
    setForegroundBanner(null);
    const currentRole = demoActive ? demoRole : (normalizePortalRole(profile?.role) || 'worker');
    const target = resolveNotificationTarget(item, currentRole);
    if (target.tab === 'chat' || target.tab === 'feed' || target.tab === 'download') {
      setShellTab(target.tab);
    } else {
      setShellTab(null);
      setActiveTab(target.tab);
    }
  };

  const go = (target) => {
    setShowMenu(false);
    if (target === 'chat' || target === 'feed' || target === 'download') {
      setShellTab(target);
    } else {
      setShellTab(null);
      setActiveTab(target);
    }
  };

  const isShell = Boolean(shellTab);

  return (
    <>
      {/* Collapsible Desktop Sidebar */}
      <nav
        className={`desktop-sidebar${sidebarCollapsed ? ' collapsed' : ''}`}
        aria-label="Portal navigation"
      >
        <div
          style={{
            padding: sidebarCollapsed ? '14px 10px' : '14px 16px',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: sidebarCollapsed ? 'center' : 'space-between',
            gap: 8,
          }}
        >
          <BrandMark size={32} showText={!sidebarCollapsed} subtitle={sidebarCollapsed ? undefined : t('cityName')} />
          {!sidebarCollapsed && (
            <button
              type="button"
              className="sidebar-collapse-btn"
              onClick={toggleSidebar}
              aria-label={t('collapseSidebar')}
              title={t('collapseSidebar')}
            >
              <PanelLeftClose size={17} />
            </button>
          )}
        </div>

        {sidebarCollapsed && (
          <div style={{ display: 'flex', justifyContent: 'center', padding: '10px 8px 0' }}>
            <button
              type="button"
              className="sidebar-collapse-btn"
              onClick={toggleSidebar}
              aria-label={t('expandSidebar')}
              title={t('expandSidebar')}
            >
              <PanelLeftOpen size={17} />
            </button>
          </div>
        )}

        <div style={{ padding: sidebarCollapsed ? '12px 10px' : '12px 16px' }}>
          <button
            type="button"
            className="sidebar-profile-card w-100"
            onClick={() => go('profile')}
            title={name}
            style={{ textAlign: 'left' }}
          >
            {profile?.photoURL && !demoActive ? (
              <img src={profile.photoURL} alt="" className="avatar-sm" style={{ objectFit: 'cover' }} />
            ) : (
              <div className="avatar-sm">{name.charAt(0).toUpperCase()}</div>
            )}
            <div className="sidebar-hide-collapsed" style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: '0.9rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--text-main)' }}>{name}</div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-dim)', fontWeight: 600 }}>{role}</div>
            </div>
            <ChevronRight size={16} color="var(--text-dim)" className="sidebar-hide-collapsed" />
          </button>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', padding: sidebarCollapsed ? '0 8px' : '0 12px' }}>
          <NavGroup label={t('navGroupPortal')} collapsed={sidebarCollapsed}>
            {tabs.map((item) => (
              <NavItem
                key={item.id}
                icon={item.icon}
                label={item.label}
                collapsed={sidebarCollapsed}
                active={!shellTab && activeTab === item.id}
                onClick={() => go(item.id)}
              />
            ))}
          </NavGroup>

          {!demoActive && (
            <NavGroup label={t('navGroupCommunity')} collapsed={sidebarCollapsed}>
              <NavItem icon={<Rss size={18} />} label={t('navFeed')} collapsed={sidebarCollapsed} active={shellTab === 'feed'} onClick={() => go('feed')} />
              {!isJobFinder && (
                <NavItem icon={<MessageSquare size={18} />} label={t('navMessages')} collapsed={sidebarCollapsed} active={shellTab === 'chat'} onClick={() => go('chat')} />
              )}
            </NavGroup>
          )}

          {extraMenuLinks.length > 0 && (
            <NavGroup label={t('navGroupMore')} collapsed={sidebarCollapsed}>
              {extraMenuLinks.map((l, i) => (
                <NavItem key={i} icon={l.icon} label={l.label} collapsed={sidebarCollapsed} onClick={() => { setShowMenu(false); l.onClick(); }} />
              ))}
            </NavGroup>
          )}

          <NavGroup label={t('navGroupPreferences')} collapsed={sidebarCollapsed}>
            {!sidebarCollapsed && (
              <div style={{ padding: '4px 6px 8px' }}>
                <LanguageSwitcher />
              </div>
            )}
            <div className={sidebarCollapsed ? 'flex justify-center' : undefined}>
              <ThemeToggle compact={sidebarCollapsed} />
            </div>
            {!demoActive && (
              <NavItem
                icon={<Bell size={18} />}
                label={unreadCount > 0 ? `${t('navNotifications')} (${unreadCount})` : t('navNotifications')}
                collapsed={sidebarCollapsed}
                onClick={() => setShowNotifs(true)}
              />
            )}
            <NavItem icon={<Download size={18} />} label={t('navDownloadApp')} collapsed={sidebarCollapsed} active={shellTab === 'download'} onClick={() => go('download')} />
            <NavItem icon={<Settings size={18} />} label={t('navProfileSettings')} collapsed={sidebarCollapsed} active={!shellTab && activeTab === 'profile'} onClick={() => go('profile')} />
          </NavGroup>
        </div>

        <div style={{ padding: sidebarCollapsed ? 8 : 12, borderTop: '1px solid var(--border)' }}>
          {demoActive ? (
            <button type="button" onClick={exitDemo} className="sidebar-signout-btn" title={t('exitDemo')} aria-label={t('exitDemo')}>
              <LogOut size={16} />
              <span className="sidebar-hide-collapsed">{t('exitDemo')}</span>
            </button>
          ) : (
            <button type="button" onClick={signOut} className="sidebar-signout-btn" title={t('signOut')} aria-label={t('signOut')}>
              <LogOut size={16} />
              <span className="sidebar-hide-collapsed">{t('signOut')}</span>
            </button>
          )}
        </div>
      </nav>

      {/* Main Content */}
      <div className="desktop-main">
        {/* Explicit Demo Mode Banner with Cross-Portal Switcher */}
        {demoActive && (
          <div className="status-banner demo" role="region" aria-label="Demo mode controls">
            <div className="flex items-center gap-2 flex-wrap">
              <span style={{ background: '#d97706', color: '#fff', padding: '2px 8px', borderRadius: 9999, fontSize: '0.68rem', fontWeight: 800 }}>DEMO</span>
              <span style={{ fontSize: '0.78rem' }}>Fictional fixtures only</span>
              <select
                aria-label="Switch demo portal"
                value={demoRole}
                onChange={(e) => { setShellTab(null); setDemoRole(e.target.value); }}
                style={{ background: '#111d30', color: '#fff', border: '1px solid rgba(255,255,255,0.25)', borderRadius: 8, padding: '4px 8px', fontSize: '0.78rem', fontWeight: 600 }}
              >
                {PORTAL_ROLES.map((p) => (
                  <option key={p.id} value={p.id}>{p.displayName}</option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={resetDemo} className="btn-outline-sm" style={{ minHeight: 34, padding: '2px 10px', color: '#fff', borderColor: 'rgba(255,255,255,0.3)' }}>
                <RotateCcw size={13} /> Reset
              </button>
              <button type="button" onClick={exitDemo} className="btn-outline-sm" style={{ minHeight: 34, padding: '2px 10px', color: '#fca5a5', borderColor: 'rgba(248,113,113,0.4)' }}>
                Exit
              </button>
            </div>
          </div>
        )}

        {/* Offline Banner */}
        {!isOnline && (
          <div className="status-banner offline" role="status">
            <span className="flex items-center gap-2"><WifiOff size={15} /> {t('offlineBanner')}</span>
          </div>
        )}

        {/* Mobile Top Bar */}
        <header className="top-bar mobile-only">
          <div className="flex items-center gap-2" style={{ minWidth: 0 }}>
            {isShell ? (
              <button type="button" onClick={() => setShellTab(null)} className="topbar-icon-btn" aria-label={t('back')}>
                <ArrowLeft size={18} />
              </button>
            ) : (
              <BrandMark size={30} showText={false} />
            )}
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: '0.68rem', color: 'var(--text-dim)', fontWeight: 700, textTransform: 'uppercase' }}>{role}</div>
              <div style={{ fontSize: '0.9rem', fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 160 }}>{name}</div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <LanguageSwitcher compact />
            {!demoActive && (
              <button type="button" onClick={() => setShowNotifs(true)} className="topbar-icon-btn" aria-label={t('navNotifications')} style={{ position: 'relative' }}>
                <Bell size={18} />
                {unreadCount > 0 && <span className="topbar-notif-dot" />}
              </button>
            )}
            <button type="button" onClick={() => setShowMenu(true)} className="topbar-icon-btn" aria-label="Open menu">
              <Menu size={18} />
            </button>
          </div>
        </header>

        {/* Scrollable Content */}
        <main
          id="scroll-area"
          ref={scrollAreaRef}
          onScroll={handleScroll}
          style={{
            flex: 1,
            overflowY: 'auto',
            overflowX: 'hidden',
            WebkitOverflowScrolling: 'touch',
            minHeight: 0,
          }}
        >
          <div
            style={{
              padding: '16px',
              paddingBottom: 'calc(var(--bottom-tabs-h) + 32px)',
              maxWidth: 1120,
              margin: '0 auto',
              width: '100%',
              display: 'flex',
              flexDirection: 'column',
              gap: 16,
            }}
          >
            {isShell ? (
              <>
                {shellTab === 'chat' && <ChatBox onBack={() => setShellTab(null)} />}
                {shellTab === 'feed' && <CommunityFeed onBack={() => setShellTab(null)} />}
                {shellTab === 'download' && <DownloadPage onBack={() => setShellTab(null)} />}
              </>
            ) : (
              <>
                {children}
                <AppFooter />
              </>
            )}
          </div>
        </main>

        {/* Mobile Floating Liquid Glass Capsule Tab Bar (max 5 items) */}
        <nav className="ios-bottom-tabs mobile-only" aria-label="Primary destinations">
          {bottomTabs.map((item) => {
            const active = !shellTab && activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`ios-tab-item${active ? ' active' : ''}`}
                onClick={() => go(item.id)}
                aria-current={active ? 'page' : undefined}
              >
                <span className="ios-tab-icon">{item.icon}</span>
                <span className="ios-tab-label">{item.shortLabel || item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Foreground Liquid Glass Notification Banner & Safe Update Prompt */}
        <ForegroundAlertBanner
          alert={foregroundBanner}
          onDismiss={() => setForegroundBanner(null)}
          onOpen={handleOpenNotification}
        />
        <UpdatePrompt
          hasActiveTrip={Boolean(demoActive && demoBooking && ['assigned', 'pickup_verified', 'in_trip'].includes(demoBooking.status))}
          hasPendingPayment={false}
        />

        {/* Notifications */}
        {showNotifs && (
          <NotificationsPanel
            onClose={() => setShowNotifs(false)}
            onSelectNotification={handleOpenNotification}
          />
        )}

        {/* Mobile Drawer */}
        {showMenu && (
          <div className="drawer-overlay mobile-only" onClick={() => setShowMenu(false)}>
            <div className="drawer-panel" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Menu">
              <div className="drawer-header">
                <BrandMark size={30} />
                <button type="button" onClick={() => setShowMenu(false)} className="topbar-icon-btn" aria-label="Close menu">
                  <X size={18} />
                </button>
              </div>
              <div style={{ flex: 1, overflowY: 'auto', padding: 12 }}>
                {approvedRoles.length > 1 && (
                  <NavGroup label={t('navGroupSwitch')}>
                    {approvedRoles.map((r) => {
                      const meta = PORTAL_ROLES.find((p) => p.id === r);
                      return (
                        <NavItem
                          key={r}
                          icon={<ChevronRight size={16} />}
                          label={meta?.displayName || r}
                          onClick={() => {
                            setShowMenu(false);
                            if (demoActive) setDemoRole(r);
                            else switchRole(r);
                          }}
                        />
                      );
                    })}
                  </NavGroup>
                )}

                <NavGroup label={t('navGroupAll')}>
                  {tabs.map((item) => (
                    <NavItem key={item.id} icon={item.icon} label={item.label} active={!shellTab && activeTab === item.id} onClick={() => go(item.id)} />
                  ))}
                </NavGroup>

                {!demoActive && (
                  <NavGroup label={t('navGroupCommunity')}>
                    <NavItem icon={<Rss size={18} />} label={t('navFeed')} active={shellTab === 'feed'} onClick={() => go('feed')} />
                    {!isJobFinder && (
                      <NavItem icon={<MessageSquare size={18} />} label={t('navMessages')} active={shellTab === 'chat'} onClick={() => go('chat')} />
                    )}
                  </NavGroup>
                )}

                <NavGroup label={t('navGroupApp')}>
                  <div style={{ padding: '4px 6px 8px' }}><LanguageSwitcher /></div>
                  <ThemeToggle />
                  <NavItem icon={<Download size={18} />} label={t('navDownloadApp')} active={shellTab === 'download'} onClick={() => go('download')} />
                  <NavItem icon={<Settings size={18} />} label={t('navProfileSettings')} onClick={() => go('profile')} />
                </NavGroup>
              </div>
              <div style={{ padding: 12, borderTop: '1px solid var(--border)' }}>
                <button type="button" onClick={demoActive ? exitDemo : signOut} className="drawer-signout-btn">
                  <LogOut size={16} /> {demoActive ? t('exitDemo') : t('signOut')}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
}

function NavGroup({ label, children, collapsed = false }) {
  return (
    <div style={{ marginBottom: 14 }}>
      {!collapsed && (
        <div style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-dim)', letterSpacing: '0.08em', padding: '0 8px 6px' }}>{label}</div>
      )}
      <div className="flex-col gap-1">{children}</div>
    </div>
  );
}

function NavItem({ icon, label, onClick, active, collapsed = false }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`shell-nav-item${active ? ' active' : ''}`}
      title={collapsed ? label : undefined}
      aria-label={collapsed ? label : undefined}
    >
      <span style={{ display: 'flex', alignItems: 'center', flexShrink: 0 }}>{icon}</span>
      {!collapsed && <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{label}</span>}
    </button>
  );
}
