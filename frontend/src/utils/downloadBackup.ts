// Fetches a backup with the sign-in token and saves it; returns an error message when it cannot
export const downloadBackup = async (id: number, name: string): Promise<string | null> => {
  try {
    const response = await fetch(`/api/v1/executive/backup-security/download/${id}`);
    if (!response.ok) return (await response.json().catch(() => null))?.message || 'Could not download the backup';
    const link = document.createElement('a');
    link.href = URL.createObjectURL(await response.blob());
    link.download = name;
    link.click();
    URL.revokeObjectURL(link.href);
    return null;
  } catch {
    return 'Could not download the backup';
  }
};
