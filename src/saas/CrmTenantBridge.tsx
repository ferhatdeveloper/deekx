/**
 * CRM oturumu değişince TenantContext’i yeniler.
 * Footer TenantSwitcher CRM tenant’larını tercih eder (TenantContext içinde).
 */
import { useEffect } from 'react';
import { useTenant } from './TenantContext';

export function CrmTenantBridge() {
  const { refresh } = useTenant();

  useEffect(() => {
    const onChange = () => refresh();
    window.addEventListener('deekx-crm-session', onChange);
    window.addEventListener('storage', onChange);
    return () => {
      window.removeEventListener('deekx-crm-session', onChange);
      window.removeEventListener('storage', onChange);
    };
  }, [refresh]);

  return null;
}
