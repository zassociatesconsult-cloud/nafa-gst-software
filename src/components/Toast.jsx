/* eslint-disable react-refresh/only-export-components */
import { useState, useEffect } from 'react';
import { CheckCircle2, AlertCircle, X } from 'lucide-react';

let pushToast = () => {};

export function toast(message, type = 'info') {
  pushToast({ id: `${Date.now()}-${Math.random()}`, message, type });
}

export default function ToastContainer() {
  const [items, setItems] = useState([]);

  useEffect(() => {
    pushToast = (item) => {
      setItems((prev) => [...prev, item]);
      setTimeout(() => {
        setItems((prev) => prev.filter((x) => x.id !== item.id));
      }, 3600);
    };
    return () => { pushToast = () => {}; };
  }, []);

  if (!items.length) return null;

  return (
    <div className="toast-container">
      {items.map((t) => (
        <div
          key={t.id}
          className="toast-item"
          style={{
            borderColor: t.type === 'error' ? 'var(--danger)' : t.type === 'success' ? 'var(--primary)' : 'var(--border)',
          }}
        >
          {t.type === 'error' ? (
            <AlertCircle size={18} style={{ color: 'var(--danger)' }} />
          ) : (
            <CheckCircle2 size={18} style={{ color: 'var(--primary)' }} />
          )}
          <span style={{ flex: 1 }}>{t.message}</span>
          <button
            type="button"
            onClick={() => setItems((prev) => prev.filter((x) => x.id !== t.id))}
            style={{ background: 'none', border: 0, cursor: 'pointer', color: 'var(--text-muted)' }}
          >
            <X size={15} />
          </button>
        </div>
      ))}
    </div>
  );
}
