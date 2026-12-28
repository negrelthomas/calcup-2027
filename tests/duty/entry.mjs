// Test entry: the table duty function, its rules and the workbook planner in one bundle.
export { default } from "../../site/netlify/functions/duty.mjs";
export * as core from "../../site/netlify/duty-core.mjs";
export * as sh from "../../site/netlify/duty-shared.mjs";
export { DATA } from "../../site/netlify/duty-games.mjs";
export * as rem from "../../site/netlify/functions/duty-reminders.mjs";
export { planTableDuty, mapGames, mapMembers } from "../../automation/mapper.mjs";
