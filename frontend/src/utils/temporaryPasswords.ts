
import { askText } from '@/utils/dialog';
import { CSV_HEADER } from '@/utils/collegeHeader';

type Account = { email: string; password: string };

// Passwords the server made for new accounts. They cannot be read again later.
export async function showTemporaryPassword(account?: Account) {
  if (account) await askText(`Temporary password for ${account.email}. Copy it now; it is not shown again.`, account.password);
}

export function downloadTemporaryPasswords(accounts: Account[] = []) {
  if (!accounts.length) return;
  const cell = (v: string) => {
    const text = /^[=+\-@]/.test(v) ? `'${v}` : v;
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const rows = [["Email", "Temporary password"], ...accounts.map((a) => [a.email, a.password])];
  const url = URL.createObjectURL(new Blob(["\uFEFF" + CSV_HEADER + rows.map((r) => r.map(cell).join(",")).join("\r\n")], { type: "text/csv" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "new-account-passwords.csv";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  window.alert(`${accounts.length} new password(s) were saved to new-account-passwords.csv in your downloads. Give each person theirs, then delete the file.`);
}
