export default function PageHeader({ icon, title, subtitle, meta, children }) {
  return (
    <div className="page-header">
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
        {icon && (
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 12,
              background: 'linear-gradient(135deg, var(--primary), var(--primary-darker))',
              color: '#fff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 6px 18px rgba(var(--primary-rgb), 0.3)',
              flexShrink: 0,
            }}
          >
            {icon}
          </div>
        )}
        <div>
          <h1 className="page-title">{title}</h1>
          {(subtitle || meta) && (
            <p className="page-subtitle">
              {subtitle}
              {meta && (
                <span
                  style={{
                    marginLeft: subtitle ? '0.5rem' : 0,
                    fontSize: '0.72rem',
                    padding: '0.1rem 0.55rem',
                    borderRadius: 999,
                    background: 'var(--bg-secondary)',
                    border: '1px solid var(--border)',
                    fontWeight: 600,
                  }}
                >
                  {meta}
                </span>
              )}
            </p>
          )}
        </div>
      </div>
      <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>{children}</div>
    </div>
  );
}
