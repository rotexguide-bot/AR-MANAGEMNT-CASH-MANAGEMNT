import codeGsRaw from '../../Code.gs?raw';

export const APPS_SCRIPT_CODE: string = codeGsRaw;

export const DEPLOYMENT_STEPS = [
  'Open Google Sheets and create a new spreadsheet (e.g., "BHAGWATI TILES — Master DB").',
  'Go to Extensions → Apps Script.',
  'Delete the default code inside Code.gs and paste the copied Bhagwati AR & Cash Management script.',
  'Select the setupSheets function and click Run (authorize permissions when prompted).',
  'Click Deploy → New deployment → Type: Web app. Set "Execute as: Me" and "Who has access: Anyone".',
  'Copy the Web App URL (https://script.google.com/macros/s/.../exec) and paste it into Connection Settings.',
  'Every daily register saves to its own DAY_YYYY-MM-DD tab (PDF layout), auto-updates MONTH_YYYY-MM, and syncs AR_Pending_Master.',
  'Default Owner login: owner@khataflow.in / PIN: 2468 · Default Danger Zone password: DELETE@2026 (change both after login).',
];

export function downloadAppsScriptFile(): void {
  const blob = new Blob([APPS_SCRIPT_CODE], { type: 'text/plain;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', 'Code.gs');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
