import React from 'react';

export function setTestRouteParams(params) { globalThis.__crustosTestRouteParams = params; }
export function setTestRouteLocation(location) { globalThis.__crustosTestRouteLocation = location; }
export function useParams() { return globalThis.__crustosTestRouteParams || {}; }
export function useLocation() { return globalThis.__crustosTestRouteLocation || { pathname: '/shift-reports/report-id', search: '' }; }
export function useNavigate() { return () => {}; }
export function Link({ to, children, ...props }) { return React.createElement('a', { href: to, ...props }, children); }
