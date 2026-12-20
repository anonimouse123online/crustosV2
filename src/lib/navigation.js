export function getVisibleNavItems(navItems, role) {
  return navItems.filter(item => {
    if (item.label === 'Branches' || item.label === 'Global Dashboard') return role === 'admin';
    if (item.label === 'Shift Reports') return ['admin','owner','manager','cashier','production_staff'].includes(role);
    if (['admin','manager','owner'].includes(role)) return true;
    if (role === 'cashier') return ['Dashboard','Point of Sale','Shift Reports'].includes(item.label);
    if (role === 'production_staff') return ['Dashboard','Production','Shift Reports'].includes(item.label);
    return false;
  }).map(item => {
    if (!item.children || role !== 'production_staff') return item;
    return { ...item, children: item.children.filter(child => !['AI Suggestions','MRP Engine'].includes(child.label)) };
  });
}
