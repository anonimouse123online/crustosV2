import React from 'react';

export function useParams() { return {}; }
export function useLocation() { return globalThis.__crustosTestLocation || { pathname: '/shift-reports', search: '' }; }
export function useNavigate() { return () => {}; }
export function Link({ to, children, ...props }) { return React.createElement('a', { href: to, ...props }, children); }
