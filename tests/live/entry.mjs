// Test entry: the live function and the workbook planner in one bundle.
export { default, turnedFinal } from "../../site/netlify/functions/live.mjs";
export { planAppScores, planLeaders, planTableDuty, mapGames } from "../../automation/mapper.mjs";
