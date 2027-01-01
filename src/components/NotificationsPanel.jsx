import { useState, useEffect, useMemo } from 'react';
import {
  X, Trash2, BellRing, MessageSquare, Briefcase,
  UserCheck, Megaphone, AlertTriangle, Car, Info, Moon, ShieldCheck, Volume2, Vibrate,
} from 'lucide-react';
import {
  collection, query, where, onSnapshot, updateDoc, deleteDoc,
  doc, orderBy,
} from 'firebase/firestore';
import { db } from '../firebase';
import { useUser } from '../context/UserContext';
import { useDemo } from '../context/DemoContext.tsx';
import { useI18n } from '../i18n/I18nContext.tsx';
import {
  DEFAULT_QUIET_HOURS,
  deduplicateNotifications,
  isWithinQuietHours,
} from '../domain/notifications.ts';

const ICONS = {
  new_application: <Briefcase size={16} color="#f59e0b" />,
  job: <Briefcase size={16} color="#f59e0b" />,
  join_accepted: <UserCheck size={16} color="#4ade80" />,
  release: <UserCheck size={16} color="#4ade80" />,
  transfer: <UserCheck size={16} color="#2dd4bf" />,
  join_rejected: <AlertTriangle size={16} color="#f87171" />,
  safety: <AlertTriangle size={16} color="#ef4444" />,
  announcement: <Megaphone size={16} color="#a78bfa" />,
  shift: <Megaphone size={16} color="#2dd4bf" />,
  message: <MessageSquare size={16} color="#60a5fa" />,
  ride: <Car size={16} color="#34d399" />,
  arrival: <Car size={16} color="#34d399" />,
  info: <Info size={16} color="#3b82f6" />,
};

const QUIET_STORAGE_KEY = 'tc-quiet-hours-v2';
const PREFS_STORAGE_KEY = 'tc-notif-prefs-v3';

const DEFAULT_PREFS = {
  sound: true,
  vibration: true,
  categories: { shift: true, pay: true, job: true, transfer: true, ride: true, safety: true },
};

export default function NotificationsPanel({ onClose, onSelectNotification }) {
  const { user } = useUser();
  const { active: demoActive, storyEvents } = useDemo();
  const { t } = useI18n();
  const [liveNotifs, setLiveNotifs] = useState([]);
  const [demoReadIds, setDemoReadIds] = useState([]);
  const [fcmStatus, setFcmStatus] = useState(() => {
    if (typeof Notification === 'undefined') return 'unsupported';
    return Notification.permission;
  });
  const [quietPrefs, setQuietPrefs] = useState(() => {
    try {
      const saved = localStorage.getItem(QUIET_STORAGE_KEY);
      return saved ? { ...DEFAULT_QUIET_HOURS, ...JSON.parse(saved) } : DEFAULT_QUIET_HOURS;
    } catch {
      return DEFAULT_QUIET_HOURS;
    }
  });
  const [alertPrefs, setAlertPrefs] = useState(() => {
    try {
      const saved = localStorage.getItem(PREFS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        return {
          ...DEFAULT_PREFS,
          ...parsed,
          categories: { ...DEFAULT_PREFS.categories, ...(parsed.categories || {}) },
        };
      }
    } catch { /* ignore */ }
    return DEFAULT_PREFS;
  });

  useEffect(() => {
    if (demoActive || !user) return undefined;
    const q = query(
      collection(db, 'notifications'),
      where('userId', '==', user.uid),
      orderBy('timestamp', 'desc'),
    );
    return onSnapshot(
      q,
      (snap) => {
        const mapped = snap.docs.map((d) => {
          const raw = d.data();
          const ts = raw.timestamp?.toMillis ? raw.timestamp.toMillis() : (Number(raw.timestamp) || Date.now());
          return { id: d.id, ...raw, timestampMs: ts };
        });
        setLiveNotifs(mapped);
      },
      () => setLiveNotifs([]),
    );
  }, [demoActive, user]);

  const [mountTimeMs] = useState(() => Date.now());
  const demoNotifs = useMemo(
    () =>
      storyEvents.map((ev, idx) => ({
        id: `demo_ntf_${idx}`,
        type: ev.includes('Gate') ? 'shift' : ev.includes('Driver') || ev.includes('pickup') ? 'arrival' : ev.includes('release') ? 'release' : 'transfer',
        title: ev.split(' — ')[1] || ev,
        body: 'Tap to open the relevant portal view.',
        dedupeKey: `demo_${idx}`,
        timestampMs: mountTimeMs - idx * 60_000,
        read: idx > 1 || demoReadIds.includes(`demo_ntf_${idx}`),
      })),
    [storyEvents, mountTimeMs, demoReadIds],
  );

  const notifs = useMemo(
    () => deduplicateNotifications(demoActive ? demoNotifs : liveNotifs),
    [demoActive, demoNotifs, liveNotifs],
  );

  const unread = notifs.filter((n) => !n.read).length;
  const quietNow = isWithinQuietHours(quietPrefs);

  const persistAlertPrefs = (next) => {
    setAlertPrefs(next);
    try { localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  };

  const toggleCategory = (cat) => {
    persistAlertPrefs({
      ...alertPrefs,
      categories: { ...alertPrefs.categories, [cat]: !alertPrefs.categories[cat] },
    });
  };

  const toggleQuietHours = () => {
    const next = { ...quietPrefs, enabled: !quietPrefs.enabled };
    setQuietPrefs(next);
    try {
      localStorage.setItem(QUIET_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const requestPushPermission = async () => {
    if (typeof Notification === 'undefined') {
      setFcmStatus('unsupported');
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      setFcmStatus(perm);
      const vapidKey = import.meta.env?.VITE_FIREBASE_VAPID_KEY;
      if (perm === 'granted' && vapidKey && !demoActive) {
        const { getMessaging, getToken, isSupported } = await import('firebase/messaging');
        if (await isSupported()) {
          const { app } = await import('../firebase');
          const reg = await navigator.serviceWorker?.getRegistration('/');
          const messaging = getMessaging(app);
          await getToken(messaging, { vapidKey, serviceWorkerRegistration: reg }).catch(() => {});
        }
      }
    } catch {
      setFcmStatus('denied');
    }
  };

  const markRead = async (id) => {
    if (demoActive) {
      setDemoReadIds((prev) => Array.from(new Set([...prev, id])));
      return;
    }
    await updateDoc(doc(db, 'notifications', id), { read: true }).catch(() => {});
  };
  const markAllRead = async () => {
    if (demoActive) {
      setDemoReadIds(notifs.map((n) => n.id));
      return;
    }
    await Promise.all(
      notifs.filter((n) => !n.read).map((n) => updateDoc(doc(db, 'notifications', n.id), { read: true }).catch(() => {})),
    );
  };
  const del = async (id) => {
    if (demoActive) return;
    await deleteDoc(doc(db, 'notifications', id)).catch(() => {});
  };

  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'var(--bg-overlay)', zIndex: 9999, display: 'flex', justifyContent: 'flex-end' }}>
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Notifications inbox"
        style={{ width: 'min(100%, 420px)', height: '100%', background: 'var(--bg-surface-solid)', borderLeft: '1px solid var(--border)', display: 'flex', flexDirection: 'column', animation: 'slideInRight 200ms ease-out' }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px', borderBottom: '1px solid var(--border)' }}>
          <div className="flex items-center gap-2">
            <BellRing size={20} color="var(--tc-teal-bright)" />
            <h3 style={{ margin: 0 }}>{t('navNotifications')}</h3>
            {unread > 0 && <span className="badge-active">{unread} new</span>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close inbox" className="btn-ghost" style={{ minWidth: 44, minHeight: 44, padding: 6, borderRadius: 12 }}>
            <X size={20} />
          </button>
        </div>

        {/* Quiet hours, Sound/Vibration, FCM & Categories */}
        <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 10, background: 'var(--bg-dark)' }}>
          <div className="flex justify-between items-center gap-2">
            <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Moon size={14} /> Quiet hours (22:00–06:00 IST){quietNow ? ' · Active' : ''}
            </span>
            <button type="button" className="btn-outline-sm" style={{ minHeight: 36, padding: '2px 10px' }} onClick={toggleQuietHours}>
              {quietPrefs.enabled ? 'On' : 'Off'}
            </button>
          </div>

          <div className="flex gap-2 flex-wrap">
            <button
              type="button"
              className={`badge-outline ${alertPrefs.sound ? 'active' : ''}`}
              onClick={() => persistAlertPrefs({ ...alertPrefs, sound: !alertPrefs.sound })}
            >
              <Volume2 size={13} /> {t('soundAlerts')}
            </button>
            <button
              type="button"
              className={`badge-outline ${alertPrefs.vibration ? 'active' : ''}`}
              onClick={() => persistAlertPrefs({ ...alertPrefs, vibration: !alertPrefs.vibration })}
            >
              <Vibrate size={13} /> {t('vibrationAlerts')}
            </button>
          </div>

          <div>
            <div style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-dim)', marginBottom: 4 }}>{t('notifPrefs').toUpperCase()}</div>
            <div className="flex gap-1 flex-wrap">
              {Object.entries(alertPrefs.categories).map(([cat, enabled]) => (
                <button
                  key={cat}
                  type="button"
                  className={`badge-outline ${enabled ? 'active' : ''}`}
                  style={{ minHeight: 30, padding: '2px 10px', textTransform: 'capitalize' }}
                  onClick={() => toggleCategory(cat)}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div className="flex justify-between items-center gap-2">
            <span style={{ fontSize: '0.75rem', color: 'var(--text-dim)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <ShieldCheck size={13} />
              Push: {fcmStatus === 'granted' ? (import.meta.env?.VITE_FIREBASE_VAPID_KEY ? 'FCM ready' : 'Granted (set VAPID key for web push)') : fcmStatus}
            </span>
            {fcmStatus !== 'granted' && fcmStatus !== 'unsupported' && (
              <button type="button" className="btn-outline-sm" style={{ minHeight: 34, padding: '2px 10px' }} onClick={requestPushPermission}>
                Enable
              </button>
            )}
          </div>
        </div>

        {notifs.length > 0 && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 16px', borderBottom: '1px solid var(--border)' }}>
            <button type="button" onClick={markAllRead} className="btn-link" style={{ fontSize: '0.8rem', minHeight: 36 }}>
              {t('markAllRead')}
            </button>
            <span style={{ fontSize: '0.72rem', color: 'var(--text-dim)' }}>Deduplicated by alert key</span>
          </div>
        )}

        <div style={{ flex: 1, overflowY: 'auto', padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
          {notifs.length === 0 ? (
            <div style={{ textAlign: 'center', color: 'var(--text-dim)', padding: '48px 16px' }}>
              <BellRing size={40} style={{ marginBottom: 8, opacity: 0.6 }} />
              <div>No notifications yet.</div>
            </div>
          ) : (
            notifs.map((n) => (
              <div
                key={n.id}
                onClick={() => {
                  if (!n.read) markRead(n.id);
                  if (onSelectNotification) onSelectNotification(n);
                }}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 10,
                  padding: 12,
                  borderRadius: 14,
                  background: n.read ? 'var(--bg-dark)' : 'var(--tc-teal-soft)',
                  border: `1px solid ${n.read ? 'var(--border)' : 'rgba(13,148,136,0.45)'}`,
                  cursor: 'pointer',
                  position: 'relative',
                }}
              >
                <div style={{ marginTop: 2, flexShrink: 0 }}>{ICONS[n.category || n.type] || ICONS.info}</div>
                <div style={{ flex: 1, paddingRight: 22 }}>
                  <div style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-dim)', textTransform: 'uppercase' }}>
                    {n.category || n.type}
                  </div>
                  <div style={{ fontSize: '0.9rem', fontWeight: n.read ? 500 : 700, color: 'var(--text-main)' }}>{n.title}</div>
                  {n.body && <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: 2 }}>{n.body}</div>}
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-dim)', marginTop: 4 }}>
                    {new Date(n.timestampMs).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'short', timeStyle: 'short' })}
                  </div>
                </div>
                {!demoActive && (
                  <button
                    type="button"
                    aria-label="Delete notification"
                    onClick={(e) => {
                      e.stopPropagation();
                      del(n.id);
                    }}
                    style={{ position: 'absolute', top: 8, right: 8, background: 'none', border: 'none', color: 'var(--text-dim)', cursor: 'pointer', padding: 6 }}
                  >
                    <Trash2 size={15} />
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
