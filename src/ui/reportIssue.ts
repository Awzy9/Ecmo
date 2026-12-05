/** Builds a problem report from what the user typed plus non-personal technical context. Nothing is sent anywhere by the app:
 *  the user chooses to open a prefilled public GitHub issue or to copy the text. */
export const REPO_URL = 'https://github.com/Awzy9/Ecmo';
export const CATEGORIES = ['Wrong or confusing physiology', 'Wrong or confusing machine behaviour', 'Visual or 3D problem', 'Mobile or touch problem', 'Performance or crash', 'Text, spelling or explanation', 'Other'] as const;
export type Category = (typeof CATEGORIES)[number];
export interface ReportContext { build: string; time: string; userAgent: string; viewport: string; pixelRatio: number; camera: string; selected: string | null; look: string; simTimeS: number; controls: Record<string, number | boolean>; }

const MAX_TEXT = 1500;
export function buildReport(category: Category, what: string, expected: string, ctx: ReportContext) {
  const clip = (s: string) => s.trim().slice(0, MAX_TEXT);
  const title = `[${category}] ${clip(what).split('\n')[0].slice(0, 70) || 'Report'}`;
  const body = [
    `**Category:** ${category}`, '', '**What happened**', clip(what) || '_not provided_', '', '**What I expected**', clip(expected) || '_not provided_', '',
    '<details><summary>Technical context (no personal data)</summary>', '',
    `- Build: ${ctx.build}`, `- Reported at: ${ctx.time}`, `- Browser: ${ctx.userAgent}`, `- Viewport: ${ctx.viewport} @${ctx.pixelRatio}x`,
    `- View: camera ${ctx.camera}, selected ${ctx.selected ?? 'none'}, look ${ctx.look}`, `- Simulated time: ${ctx.simTimeS.toFixed(0)} s`,
    `- Machine controls: ${Object.entries(ctx.controls).map(([k, v]) => `${k}=${typeof v === 'number' ? +v.toFixed(2) : v}`).join(', ')}`, '', '</details>', '',
    '_Educational simulator with fictional physiology. Please do not include patient information or real clinical details._',
  ].join('\n');
  const url = `${REPO_URL}/issues/new?${new URLSearchParams({ title, body, labels: 'user-report' }).toString()}`;
  return { title, body, url };
}
