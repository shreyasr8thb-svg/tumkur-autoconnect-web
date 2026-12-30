export default function AppFooter() {
  return (
    <footer style={{ textAlign: 'center', fontSize: '0.75rem', color: 'var(--text-dim)', padding: '16px 8px', display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div>Tumkur Connect · Tumakuru Workforce &amp; Commute Platform</div>
      <div style={{ display: 'flex', justifyContent: 'center', gap: 16, flexWrap: 'wrap' }}>
        <a href="/download" style={{ color: 'var(--text-muted)', textDecoration: 'underline' }}>Download &amp; PWA Guide</a>
        <a href="mailto:tumkuru.connect@gmail.com" style={{ color: 'var(--text-muted)', textDecoration: 'underline' }}>Help &amp; Support</a>
      </div>
    </footer>
  );
}
