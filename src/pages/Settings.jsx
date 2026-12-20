import { useState } from 'react';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Settings as SettingsIcon, Users, Building2, SlidersHorizontal } from 'lucide-react';
import UsersTab from '@/components/settings/UsersTab';
import CompanyTab from '@/components/settings/CompanyTab';
import DefaultsTab from '@/components/settings/DefaultsTab';
import { useAuth } from '@/lib/AuthContext';

export default function Settings() {
  const [tab, setTab] = useState('users');
  const { user } = useAuth();

  if (!['admin','owner'].includes(user?.role)) {
    return <div className="p-6"><div className="max-w-xl rounded-xl border border-border bg-card p-6"><h1 className="font-sora font-semibold">Access restricted</h1><p className="mt-2 text-sm text-muted-foreground">This account cannot manage users or system settings.</p></div></div>;
  }

  return (
    <div className="p-6 space-y-5 max-w-5xl">
      <div>
        <h1 className="text-xl font-sora font-bold flex items-center gap-2">
          <SettingsIcon className="w-5 h-5 text-primary" /> Settings
        </h1>
        <p className="text-sm text-muted-foreground mt-0.5">{user?.role === 'owner' ? 'Manage staff access for this bakery. Bakery-specific configuration is not available yet.' : 'Manage staff access, company information and operational defaults'}</p>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        {user?.role === 'admin' && <TabsList>
          <TabsTrigger value="users"><Users className="w-3.5 h-3.5 mr-1.5" /> Users &amp; Access</TabsTrigger>
          <TabsTrigger value="company"><Building2 className="w-3.5 h-3.5 mr-1.5" /> Company &amp; System</TabsTrigger>
          <TabsTrigger value="defaults"><SlidersHorizontal className="w-3.5 h-3.5 mr-1.5" /> Branch &amp; Stock</TabsTrigger>
        </TabsList>}
        <TabsContent value="users" className="mt-4"><UsersTab /></TabsContent>
        {user?.role === 'admin' && <><TabsContent value="company" className="mt-4"><CompanyTab /></TabsContent>
        <TabsContent value="defaults" className="mt-4"><DefaultsTab /></TabsContent></>}
      </Tabs>
    </div>
  );
}
