import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { loadSettings, saveSettings } from '@/lib/settings';
import { useAuth } from '@/lib/AuthContext';

export function useSettings() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const { data, isLoading } = useQuery({ queryKey: ['app_settings'], queryFn: loadSettings, enabled: isAdmin });
  const mutation = useMutation({
    mutationFn: settings => {
      if (!isAdmin) throw new Error('Only Super Administrators can access global settings.');
      return saveSettings(settings);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['app_settings'] }),
  });
  return { settings: data, isLoading, save: mutation.mutateAsync, isSaving: mutation.isPending };
}
