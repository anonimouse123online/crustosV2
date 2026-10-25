import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { loadSettings, saveSettings } from '@/lib/settings';

export function useSettings() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ['app_settings'], queryFn: loadSettings });
  const mutation = useMutation({
    mutationFn: saveSettings,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['app_settings'] }),
  });
  return { settings: data, isLoading, save: mutation.mutateAsync, isSaving: mutation.isPending };
}