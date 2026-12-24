// Test entry: the table duty function, its rules and the workbook planner in one bundle.
export { default } from "../../site/netlify/functions/duty.mjs";
export * as core from "../../site/netlify/duty-core.mjs";
export { DATA } from "../../site/netlify/duty-games.mjs";
export { planTableDuty, mapGames } from "../../automation/mapper.mjs";
